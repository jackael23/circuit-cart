// Stripe webhook: REAL signature check (Stripe SDK, no network), idempotency, amount checks, cancel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { startCheckoutCore } from '../src/lib/checkout';
import { handleStripeWebhook, type WebhookDeps } from '../src/lib/stripe-webhook';
import { P, fakeRepo, freshProducts } from './fake-repo';

const SECRET = 'whsec_test_secret_for_unit_tests_only';
const stripe = new Stripe('sk_test_dummy_never_used_for_network');
const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'buyer@example.com' };
let eventSeq = 0;

/** A checkout.session.* event as Stripe would send it (only the fields we read need to be real). */
function sessionEvent(type: string, session: Record<string, unknown>, extra: { livemode?: boolean } = {}) {
  return {
    id: `evt_test_${++eventSeq}`,
    object: 'event',
    type,
    livemode: extra.livemode ?? false,
    api_version: '2026-11-18.endive',
    created: 1_797_000_000,
    data: { object: { object: 'checkout.session', mode: 'payment', currency: 'php', livemode: false, ...session } },
  };
}

function signed(payload: unknown, secret = SECRET) {
  const body = JSON.stringify(payload);
  return { body, sig: stripe.webhooks.generateTestHeaderString({ payload: body, secret }) };
}

/** Runs a real checkout first, so the webhook works on a real pending order. */
async function withPendingOrder(lines = [{ productId: P.earbuds.id, qty: 2 }]) {
  const db = fakeRepo(freshProducts());
  const logs: string[] = [];
  let sessionId = '';
  const res = await startCheckoutCore(
    {
      repo: db.repo,
      siteUrl: 'http://localhost:3000',
      sessions: { create: async () => ({ id: (sessionId = 'cs_test_abcdefghijklmnop123'), url: 'https://checkout.stripe.com/x' }) },
    },
    USER,
    lines,
  );
  assert.ok(res.ok);
  const order = db.orders.get(res.orderId)!;
  const deps: WebhookDeps = { repo: db.repo, webhooks: stripe.webhooks, secret: SECRET, log: (m) => void logs.push(m) };
  const paidSession = (over: Record<string, unknown> = {}) => ({
    id: sessionId,
    client_reference_id: order.id,
    metadata: { order_id: order.id },
    payment_status: 'paid',
    amount_total: order.total_cents,
    payment_intent: 'pi_test_123',
    customer_details: { phone: '+639171234567' },
    collected_information: {
      shipping_details: { name: 'Juan Dela Cruz', address: { line1: '1 Rizal St', line2: null, city: 'Quezon City', state: 'Metro Manila', postal_code: '1100', country: 'PH' } },
    },
    ...over,
  });
  const send = (payload: unknown) => {
    const { body, sig } = signed(payload);
    return handleStripeWebhook(body, sig, deps);
  };
  return { db, order, deps, logs, paidSession, send };
}

test('missing or wrong signature → 400 and the database is not touched', async () => {
  const { db, deps, paidSession, order } = await withPendingOrder();
  const before = db.calls.length;
  const evt = sessionEvent('checkout.session.completed', paidSession());

  assert.equal((await handleStripeWebhook(JSON.stringify(evt), null, deps)).status, 400);

  const wrongSecret = signed(evt, 'whsec_someone_else');
  assert.equal((await handleStripeWebhook(wrongSecret.body, wrongSecret.sig, deps)).status, 400);

  // Body changed after signing (e.g. attacker lowers amount_total)
  const good = signed(evt);
  const tampered = good.body.replace(String(order.total_cents), '100');
  assert.notEqual(tampered, good.body);
  assert.equal((await handleStripeWebhook(tampered, good.sig, deps)).status, 400);

  assert.equal(db.calls.length, before);
  assert.equal(order.status, 'pending');
});

test('checkout.session.completed (paid) → order paid, stock lowered, address saved', async () => {
  const { order, db, paidSession, send } = await withPendingOrder();
  const res = await send(sessionEvent('checkout.session.completed', paidSession()));
  assert.deepEqual(res, { status: 200, body: { received: true, outcome: 'marked_paid' } });
  assert.equal(order.status, 'paid');
  assert.equal(order.stripe_payment_intent, 'pi_test_123');
  assert.equal(db.products.find((p) => p.id === P.earbuds.id)!.stock, 8);
  assert.deepEqual(order.shipping_address, {
    name: 'Juan Dela Cruz', phone: '+639171234567', line1: '1 Rizal St', line2: null,
    city: 'Quezon City', state: 'Metro Manila', postal_code: '1100', country: 'PH',
  });
});

test('same event delivered twice (Stripe retry) → stock lowered only once', async () => {
  const { db, paidSession, send } = await withPendingOrder();
  const evt = sessionEvent('checkout.session.completed', paidSession());
  assert.equal((await send(evt)).body.outcome, 'marked_paid');
  assert.equal((await send(evt)).body.outcome, 'already_processed');
  assert.equal(db.products.find((p) => p.id === P.earbuds.id)!.stock, 8);
});

test('amount or currency different from the DB → NOT marked paid', async () => {
  for (const over of [{ amount_total: 100 }, { currency: 'usd' }]) {
    const { order, paidSession, send, logs } = await withPendingOrder();
    const res = await send(sessionEvent('checkout.session.completed', paidSession(over)));
    assert.equal(res.status, 200);
    assert.equal(res.body.outcome, 'amount_mismatch');
    assert.equal(order.status, 'pending');
    assert.ok(logs.some((l) => l.includes('amount mismatch')));
  }
});

test('delayed payment: completed(unpaid) waits, async_payment_succeeded marks paid', async () => {
  const { order, paidSession, send } = await withPendingOrder();
  assert.equal((await send(sessionEvent('checkout.session.completed', paidSession({ payment_status: 'unpaid' })))).body.outcome, 'waiting_for_async_payment');
  assert.equal(order.status, 'pending');
  assert.equal((await send(sessionEvent('checkout.session.async_payment_succeeded', paidSession()))).body.outcome, 'marked_paid');
  assert.equal(order.status, 'paid');
});

test('expired or failed payment → order cancelled; never cancels a paid order', async () => {
  const a = await withPendingOrder();
  assert.equal((await a.send(sessionEvent('checkout.session.expired', a.paidSession({ payment_status: 'unpaid' })))).body.outcome, 'cancelled');
  assert.equal(a.order.status, 'cancelled');

  const b = await withPendingOrder();
  await b.send(sessionEvent('checkout.session.completed', b.paidSession()));
  assert.equal((await b.send(sessionEvent('checkout.session.async_payment_failed', b.paidSession()))).body.outcome, 'not_pending');
  assert.equal(b.order.status, 'paid');
});

test('paid after the order was cancelled → flagged for refund, not marked paid', async () => {
  const { order, paidSession, send, logs } = await withPendingOrder();
  order.status = 'cancelled';
  assert.equal((await send(sessionEvent('checkout.session.completed', paidSession()))).body.outcome, 'paid_but_cancelled');
  assert.equal(order.status, 'cancelled');
  assert.ok(logs.some((l) => l.includes('Refund')));
});

test('session id of another checkout → ignored', async () => {
  const { order, paidSession, send } = await withPendingOrder();
  const res = await send(sessionEvent('checkout.session.completed', paidSession({ id: 'cs_test_someoneelse0000000' })));
  assert.equal(res.body.outcome, 'session_mismatch');
  assert.equal(order.status, 'pending');
});

test('events not from this shop are acknowledged and ignored', async () => {
  const { paidSession, send, db } = await withPendingOrder();
  const before = db.calls.length;
  assert.equal((await send(sessionEvent('checkout.session.completed', paidSession({ metadata: {}, client_reference_id: null })))).body.outcome, 'no_order_id');
  assert.equal((await send(sessionEvent('checkout.session.completed', paidSession({ metadata: { order_id: "x'; drop table orders;--" }, client_reference_id: null })))).body.outcome, 'no_order_id');
  assert.equal((await send(sessionEvent('checkout.session.completed', paidSession(), { livemode: true }))).body.outcome, 'livemode_ignored');
  assert.equal((await send({ ...sessionEvent('payment_intent.created', {}), data: { object: { object: 'payment_intent' } } })).body.outcome, 'ignored');
  assert.equal(db.calls.length, before);

  const unknown = '99999999-9999-4999-8999-999999999999';
  assert.equal((await send(sessionEvent('checkout.session.completed', paidSession({ metadata: { order_id: unknown }, client_reference_id: unknown })))).body.outcome, 'unknown_order');
});

test('database error → 500 so Stripe retries; retry later succeeds', async () => {
  const { db, order, paidSession, send } = await withPendingOrder();
  const evt = sessionEvent('checkout.session.completed', paidSession());
  db.failOn.add('markPaid');
  const res = await send(evt);
  assert.equal(res.status, 500);
  assert.equal(order.status, 'pending');
  db.failOn.clear();
  assert.equal((await send(evt)).body.outcome, 'marked_paid');
});
