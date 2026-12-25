// The real Next.js route handler (route.ts) with its real wiring: env → Stripe client → Supabase admin client.
// Supabase HTTP is faked via global fetch. Run with:  npx tsx --conditions=react-server --test test/route.test.ts
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';

const SECRET = 'whsec_route_test';
const ORDER = '00000000-0000-4000-8000-0000000000aa';
const SESSION = 'cs_test_routetest000000001';
const supabaseCalls: string[] = [];
let POST: (req: Request) => Promise<Response>;

before(async () => {
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: 'http://supabase.test',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-placeholder',
    SUPABASE_SECRET_KEY: 'secret-placeholder',
    STRIPE_SECRET_KEY: 'sk_test_placeholder',
    STRIPE_WEBHOOK_SECRET: SECRET,
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    if (url.host !== 'supabase.test') return realFetch(input, init);
    supabaseCalls.push(`${req.method} ${url.pathname}`);
    assert.equal(req.headers.get('apikey'), 'secret-placeholder', 'uses the secret key');
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (url.pathname === '/rest/v1/orders' && req.method === 'GET') {
      return json({ id: ORDER, status: 'pending', total_cents: 144900, stripe_session_id: SESSION, items: [] });
    }
    if (url.pathname === '/rest/v1/rpc/mark_order_paid') return json(true);
    if (req.method === 'PATCH') return new Response(null, { status: 204 });
    return new Response('{}', { status: 404 });
  };
  ({ POST } = await import('../src/app/api/stripe/webhook/route'));
});

function stripeRequest(body: string, signature?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (signature) headers['stripe-signature'] = signature;
  return new Request('http://localhost:3000/api/stripe/webhook', { method: 'POST', headers, body });
}

test('POST with a valid signature marks the order paid', async () => {
  const body = JSON.stringify({
    id: 'evt_route_1', object: 'event', type: 'checkout.session.completed', livemode: false,
    data: { object: { id: SESSION, object: 'checkout.session', mode: 'payment', payment_status: 'paid', currency: 'php', amount_total: 144900, metadata: { order_id: ORDER }, client_reference_id: ORDER, payment_intent: 'pi_test_r' } },
  });
  const sig = new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload: body, secret: SECRET });
  const res = await POST(stripeRequest(body, sig));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { received: true, outcome: 'marked_paid' });
  assert.deepEqual(supabaseCalls, ['GET /rest/v1/orders', 'POST /rest/v1/rpc/mark_order_paid']);
});

test('POST without a signature → 400, no database call', async () => {
  supabaseCalls.length = 0;
  const res = await POST(stripeRequest('{"id":"evt_x"}'));
  assert.equal(res.status, 400);
  assert.equal(supabaseCalls.length, 0);
});

test('live Stripe key is refused (demo is test mode only)', async () => {
  const { stripeSecretKey } = await import('../src/lib/env');
  const saved = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = 'sk_live_placeholder';
  try {
    assert.throws(() => stripeSecretKey(), /TEST key/);
  } finally {
    process.env.STRIPE_SECRET_KEY = saved;
  }
});
