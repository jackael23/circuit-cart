// Checkout server-action logic: input checks, prices from DB, Stripe session params, failure cleanup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type Stripe from 'stripe';
import {
  FREE_SHIPPING_MIN_CENTS, SHIPPING_FEE_CENTS, parseCartLines, shippingCentsFor, startCheckoutCore,
  type CheckoutSessionsApi,
} from '../src/lib/checkout';
import { CheckoutError, checkoutErrorFromDb } from '../src/lib/orders-repo';
import { P, fakeRepo, freshProducts } from './fake-repo';

const USER = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'buyer@example.com' };
const NOW = new Date('2026-12-11T01:00:00Z');

function fakeSessions(opts: { fail?: boolean; noUrl?: boolean } = {}) {
  const created: { params: Stripe.Checkout.SessionCreateParams; options?: Stripe.RequestOptions }[] = [];
  const sessions: CheckoutSessionsApi = {
    async create(params, options) {
      created.push({ params, options });
      if (opts.fail) throw new Error('Stripe is down');
      const id = `cs_test_${'a'.repeat(20)}${created.length}`;
      return { id, url: opts.noUrl ? null : `https://checkout.stripe.com/c/pay/${id}` };
    },
  };
  return { sessions, created };
}

function setup(sessionOpts?: { fail?: boolean; noUrl?: boolean }) {
  const db = fakeRepo(freshProducts());
  const stripe = fakeSessions(sessionOpts);
  const logs: string[] = [];
  const deps = { repo: db.repo, sessions: stripe.sessions, siteUrl: 'http://localhost:3000', now: () => NOW, log: (m: string) => void logs.push(m) };
  return { db, stripe, deps, logs };
}

test('login is required and nothing is written', async () => {
  const { db, stripe, deps } = setup();
  const res = await startCheckoutCore(deps, null, [{ productId: P.earbuds.id, qty: 1 }]);
  assert.deepEqual(res, { ok: false, code: 'login_required', message: 'Please log in to check out.' });
  assert.equal(db.calls.length, 0);
  assert.equal(stripe.created.length, 0);
});

test('parseCartLines merges duplicates and rejects bad input', () => {
  assert.deepEqual(parseCartLines([{ productId: P.earbuds.id.toUpperCase(), qty: 1 }, { productId: P.earbuds.id, qty: 2 }]), [
    { productId: P.earbuds.id, qty: 3 },
  ]);
  const bad: unknown[] = [
    null, 'x', [], {},
    [{ productId: 'not-a-uuid', qty: 1 }],
    [{ productId: P.earbuds.id, qty: 0 }],
    [{ productId: P.earbuds.id, qty: 100 }],
    [{ productId: P.earbuds.id, qty: 1.5 }],
    [{ productId: P.earbuds.id, qty: '2' }],
    [{ productId: P.earbuds.id, qty: 60 }, { productId: P.earbuds.id, qty: 60 }], // 120 after merge
    Array.from({ length: 51 }, () => ({ productId: P.earbuds.id, qty: 1 })),
  ];
  for (const input of bad) assert.throws(() => parseCartLines(input), CheckoutError, JSON.stringify(input)?.slice(0, 60));
});

test('shipping: flat fee below ₱3,000, free from ₱3,000', () => {
  assert.equal(shippingCentsFor(FREE_SHIPPING_MIN_CENTS - 1), SHIPPING_FEE_CENTS);
  assert.equal(shippingCentsFor(FREE_SHIPPING_MIN_CENTS), 0);
});

test('happy path: order from DB prices, Stripe session from the order, session id saved', async () => {
  const { db, stripe, deps } = setup();
  // A price sent by the browser is ignored (only productId + qty are read).
  const res = await startCheckoutCore(deps, USER, [{ productId: P.earbuds.id, qty: 2, price_cents: 1 } as never, { productId: P.charger.id, qty: 1 }]);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  const order = db.orders.get(res.orderId)!;
  assert.equal(order.subtotal_cents, 2 * 129_900 + 89_900);
  assert.equal(order.shipping_cents, 0, '₱3,497 → free shipping');
  assert.equal(order.total_cents, 349_700);

  const { params, options } = stripe.created[0];
  assert.equal(options?.idempotencyKey, `checkout_${order.id}`);
  assert.equal(params.mode, 'payment');
  assert.equal(params.client_reference_id, order.id);
  assert.deepEqual(params.metadata, { order_id: order.id });
  assert.deepEqual(params.payment_intent_data?.metadata, { order_id: order.id });
  assert.equal(params.customer_email, USER.email);
  assert.deepEqual(
    params.line_items?.map((l) => [l.price_data?.product_data?.name, l.price_data?.unit_amount, l.price_data?.currency, l.quantity]),
    [['Alon Buds Pro', 129_900, 'php', 2], ['Kidlat 65W Charger', 89_900, 'php', 1]],
  );
  const rate = params.shipping_options?.[0].shipping_rate_data;
  assert.equal(rate?.fixed_amount?.amount, 0);
  assert.equal(rate?.display_name, 'Free shipping');
  assert.deepEqual(params.shipping_address_collection?.allowed_countries, ['PH']);
  assert.equal(params.success_url, 'http://localhost:3000/checkout/success?session_id={CHECKOUT_SESSION_ID}');
  assert.equal(params.cancel_url, 'http://localhost:3000/cart?checkout=cancelled');
  assert.equal(params.expires_at, NOW.getTime() / 1000 + 31 * 60);

  assert.equal(order.stripe_session_id, 'cs_test_aaaaaaaaaaaaaaaaaaaa1');
  assert.equal(res.url, 'https://checkout.stripe.com/c/pay/cs_test_aaaaaaaaaaaaaaaaaaaa1');
  assert.equal(order.status, 'pending', 'only the webhook marks it paid');
});

test('small order pays the shipping fee, and Stripe total = DB total', async () => {
  const { db, stripe, deps } = setup();
  const res = await startCheckoutCore(deps, USER, [{ productId: P.charger.id, qty: 1 }]);
  assert.ok(res.ok);
  const order = db.orders.get(res.ok ? res.orderId : '')!;
  assert.equal(order.shipping_cents, SHIPPING_FEE_CENTS);
  const p = stripe.created[0].params;
  const stripeTotal =
    p.line_items!.reduce((s, l) => s + l.price_data!.unit_amount! * l.quantity!, 0) +
    p.shipping_options![0].shipping_rate_data!.fixed_amount!.amount;
  assert.equal(stripeTotal, order.total_cents);
  assert.equal(p.shipping_options![0].shipping_rate_data!.display_name, 'Standard shipping');
});

test('hidden product: friendly error, no order, no Stripe call', async () => {
  const { db, stripe, deps } = setup();
  const res = await startCheckoutCore(deps, USER, [{ productId: P.hidden.id, qty: 1 }]);
  assert.deepEqual(res, { ok: false, code: 'unavailable', message: 'An item in your cart is no longer available.' });
  assert.equal(db.orders.size, 0);
  assert.equal(stripe.created.length, 0);
});

test('not enough stock: message names the product', async () => {
  const { db, stripe, deps } = setup();
  const res = await startCheckoutCore(deps, USER, [{ productId: P.charger.id, qty: 2 }]);
  assert.deepEqual(res, { ok: false, code: 'out_of_stock', message: 'Not enough stock for Kidlat 65W Charger' });
  assert.equal(db.orders.size, 0);
  assert.equal(stripe.created.length, 0);
});

test('Stripe down: pending order is cancelled, user sees a retry message', async () => {
  const { db, deps, logs } = setup({ fail: true });
  const res = await startCheckoutCore(deps, USER, [{ productId: P.earbuds.id, qty: 1 }]);
  assert.equal(res.ok, false);
  assert.equal(!res.ok && res.code, 'server_error');
  assert.equal([...db.orders.values()][0].status, 'cancelled');
  assert.ok(logs.some((l) => l.includes('Stripe session failed')));
});

test('Stripe returns no URL: order cancelled', async () => {
  const { db, deps } = setup({ noUrl: true });
  const res = await startCheckoutCore(deps, USER, [{ productId: P.earbuds.id, qty: 1 }]);
  assert.equal(!res.ok && res.code, 'server_error');
  assert.equal([...db.orders.values()][0].status, 'cancelled');
});

test('saving the session id fails: checkout still continues (webhook uses metadata)', async () => {
  const { db, deps, logs } = setup();
  db.failOn.add('attachSession');
  const res = await startCheckoutCore(deps, USER, [{ productId: P.earbuds.id, qty: 1 }]);
  assert.equal(res.ok, true);
  assert.ok(logs.some((l) => l.includes('attachSession failed')));
});

test('database down: server_error, nothing sent to Stripe', async () => {
  const { db, stripe, deps } = setup();
  db.failOn.add('createPendingOrder');
  const res = await startCheckoutCore(deps, USER, [{ productId: P.earbuds.id, qty: 1 }]);
  assert.equal(!res.ok && res.code, 'server_error');
  assert.equal(stripe.created.length, 0);
});

test('Postgres error codes from create_pending_order map to friendly codes', () => {
  assert.equal(checkoutErrorFromDb({ code: 'P0002', message: 'not enough stock for X' }).message, 'Not enough stock for X');
  assert.equal(checkoutErrorFromDb({ code: 'P0001', message: 'product ... is not available' }).code, 'unavailable');
  assert.equal(checkoutErrorFromDb({ code: '22023', message: 'cart is empty' }).code, 'empty_cart');
  assert.equal(checkoutErrorFromDb({ code: '22023', message: 'invalid quantity for X' }).code, 'invalid_cart');
  assert.equal(checkoutErrorFromDb({ code: '42501', message: 'permission denied' }).code, 'server_error');
});
