// Checks the HTTP requests the Supabase orders repo sends (fetch is faked, no server).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/db';
import { CheckoutError, supabaseOrdersRepo } from '../src/lib/orders-repo';

const calls: { url: URL; method: string; body?: unknown; headers: Headers }[] = [];
let reply: { status: number; body: unknown } = { status: 200, body: [] };
const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  const text = typeof init?.body === 'string' ? init.body : undefined;
  calls.push({ url: new URL(req.url), method: req.method, headers: req.headers, body: text ? JSON.parse(text) : undefined });
  return new Response(reply.status === 204 ? null : JSON.stringify(reply.body), { status: reply.status, headers: { 'content-type': 'application/json' } });
};
const admin = createClient<Database>('http://localhost:54321', 'secret-key-placeholder', {
  global: { fetch: fakeFetch },
  auth: { persistSession: false },
});
const repo = supabaseOrdersRepo(admin);
const last = () => calls[calls.length - 1];
const ORDER = '00000000-0000-4000-8000-000000000001';

test('createPendingOrder calls the RPC with product ids + qty only', async () => {
  reply = { status: 200, body: ORDER };
  const id = await repo.createPendingOrder('user-1', [{ productId: 'p1', qty: 2 }], 15000);
  assert.equal(id, ORDER);
  assert.equal(last().method, 'POST');
  assert.equal(last().url.pathname, '/rest/v1/rpc/create_pending_order');
  assert.deepEqual(last().body, { p_user_id: 'user-1', p_items: [{ product_id: 'p1', qty: 2 }], p_shipping_cents: 15000 });
});

test('createPendingOrder turns Postgres errors into friendly CheckoutErrors', async () => {
  reply = { status: 400, body: { code: 'P0002', message: 'not enough stock for Kidlat 65W Charger', details: null, hint: null } };
  await assert.rejects(repo.createPendingOrder('u', [{ productId: 'p', qty: 9 }], 0), (e: unknown) => {
    assert.ok(e instanceof CheckoutError);
    assert.equal(e.code, 'out_of_stock');
    assert.equal(e.message, 'Not enough stock for Kidlat 65W Charger');
    return true;
  });
});

test('getPrices asks for active products only', async () => {
  reply = { status: 200, body: [{ id: 'p1', price_cents: 129900 }] };
  const prices = await repo.getPrices(['p1', 'p2']);
  assert.deepEqual([...prices], [['p1', 129900]]);
  const p = last().url.searchParams;
  assert.equal(p.get('id'), 'in.(p1,p2)');
  assert.equal(p.get('is_active'), 'eq.true');
});

test('attachSession only touches a pending order', async () => {
  reply = { status: 204, body: null };
  await repo.attachSession(ORDER, 'cs_test_1');
  assert.equal(last().method, 'PATCH');
  assert.equal(last().url.searchParams.get('id'), `eq.${ORDER}`);
  assert.equal(last().url.searchParams.get('status'), 'eq.pending');
  assert.deepEqual(last().body, { stripe_session_id: 'cs_test_1' });
});

test('markPaid calls mark_order_paid and returns its boolean', async () => {
  reply = { status: 200, body: true };
  assert.equal(await repo.markPaid(ORDER, 'cs_test_1', 'pi_1'), true);
  assert.equal(last().url.pathname, '/rest/v1/rpc/mark_order_paid');
  assert.deepEqual(last().body, { p_order_id: ORDER, p_session_id: 'cs_test_1', p_payment_intent: 'pi_1' });
  reply = { status: 200, body: false };
  assert.equal(await repo.markPaid(ORDER, 'cs_test_1', null), false);
  reply = { status: 500, body: { code: 'XX000', message: 'boom' } };
  await assert.rejects(repo.markPaid(ORDER, 'cs_test_1', null), CheckoutError);
});

test('cancelPending: pending → cancelled only, reports whether it changed', async () => {
  reply = { status: 200, body: [{ id: ORDER }] };
  assert.equal(await repo.cancelPending(ORDER), true);
  assert.equal(last().url.searchParams.get('status'), 'eq.pending');
  assert.deepEqual(last().body, { status: 'cancelled' });
  reply = { status: 200, body: [] };
  assert.equal(await repo.cancelPending(ORDER), false);
});

test('saveShippingAddress never overwrites an existing address', async () => {
  reply = { status: 204, body: null };
  await repo.saveShippingAddress(ORDER, { city: 'Quezon City' });
  assert.equal(last().url.searchParams.get('shipping_address'), 'is.null');
});
