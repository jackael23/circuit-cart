// End-to-end on a REAL local Postgres 16 with the M1 migrations + seed:
// checkout core → create_pending_order() → (fake Stripe page) → signed webhook → mark_order_paid().
// Run with test/run_pg_checkout_test.sh (local test server only, NEVER Supabase).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import Stripe from 'stripe';
import type { Json, OrderWithItems } from '../src/types/db';
import { FREE_SHIPPING_MIN_CENTS, SHIPPING_FEE_CENTS, startCheckoutCore, type CheckoutSessionsApi } from '../src/lib/checkout';
import { CheckoutError, checkoutErrorFromDb, type OrdersRepo } from '../src/lib/orders-repo';
import { handleStripeWebhook } from '../src/lib/stripe-webhook';

const CONN = process.env.PG_TEST_URL ?? 'postgres://postgres@localhost:5432/cc_test';
const SECRET = 'whsec_pg_integration_test';
const stripe = new Stripe('sk_test_dummy_never_used_for_network');

// superuser: setup + checking results.  server: acts as Supabase's service_role, like the real app.
const su = new pg.Pool({ connectionString: CONN, max: 2 });
const server = new pg.Pool({ connectionString: CONN, max: 4 });
server.on('connect', (c) => void c.query('set role service_role'));

/** Same behaviour as supabaseOrdersRepo, but over plain SQL (no PostgREST locally). */
const pgRepo: OrdersRepo = {
  async getPrices(ids) {
    const { rows } = await server.query('select id, price_cents from public.products where id = any($1::uuid[]) and is_active', [ids]);
    return new Map(rows.map((r) => [r.id, r.price_cents]));
  },
  async createPendingOrder(userId, lines, shippingCents) {
    try {
      const items = JSON.stringify(lines.map((l) => ({ product_id: l.productId, qty: l.qty })));
      const { rows } = await server.query('select public.create_pending_order($1, $2::jsonb, $3) as id', [userId, items, shippingCents]);
      return rows[0].id;
    } catch (e) {
      throw checkoutErrorFromDb(e as { code?: string; message?: string });
    }
  },
  async getOrder(id) {
    const o = await server.query('select * from public.orders where id = $1', [id]);
    if (o.rowCount === 0) return null;
    const items = await server.query('select * from public.order_items where order_id = $1 order by id', [id]);
    return { ...o.rows[0], items: items.rows } as OrderWithItems;
  },
  async attachSession(id, sessionId) {
    await server.query(`update public.orders set stripe_session_id = $2 where id = $1 and status = 'pending'`, [id, sessionId]);
  },
  async markPaid(id, sessionId, pi) {
    const { rows } = await server.query('select public.mark_order_paid($1, $2, $3) as ok', [id, sessionId, pi]);
    return rows[0].ok === true;
  },
  async cancelPending(id) {
    const r = await server.query(`update public.orders set status = 'cancelled' where id = $1 and status = 'pending' returning id`, [id]);
    return (r.rowCount ?? 0) > 0;
  },
  async saveShippingAddress(id, address: Json) {
    await server.query('update public.orders set shipping_address = $2 where id = $1 and shipping_address is null', [id, JSON.stringify(address)]);
  },
};

let seq = 0;
function fakeStripePage() {
  const created: Stripe.Checkout.SessionCreateParams[] = [];
  const sessions: CheckoutSessionsApi = {
    async create(params) {
      created.push(params);
      const id = `cs_test_pg${String(++seq).padStart(16, '0')}`;
      return { id, url: `https://checkout.stripe.com/c/pay/${id}` };
    },
  };
  return { sessions, created };
}

/** What Stripe would POST after the customer pays on its page. */
function webhook(type: string, sessionId: string, order: { id: string; total_cents: number }, over: Record<string, unknown> = {}) {
  const body = JSON.stringify({
    id: `evt_pg_${++seq}`, object: 'event', type, livemode: false, created: 1_797_000_000,
    data: {
      object: {
        id: sessionId, object: 'checkout.session', mode: 'payment', currency: 'php', livemode: false,
        client_reference_id: order.id, metadata: { order_id: order.id },
        payment_status: 'paid', amount_total: order.total_cents, payment_intent: `pi_test_${seq}`,
        customer_details: { phone: '+639170000000' },
        collected_information: { shipping_details: { name: 'Maria Clara', address: { line1: '5 Mabini St', city: 'Manila', state: 'Metro Manila', postal_code: '1000', country: 'PH' } } },
        ...over,
      },
    },
  });
  const sig = stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET });
  return handleStripeWebhook(body, sig, { repo: pgRepo, webhooks: stripe.webhooks, secret: SECRET, log: () => {} });
}

const stockOf = async (id: string) => (await su.query('select stock from public.products where id = $1', [id])).rows[0].stock as number;
const orderRow = async (id: string) => (await su.query('select * from public.orders where id = $1', [id])).rows[0];
async function newUser(email: string) {
  const { rows } = await su.query('insert into auth.users (email) values ($1) returning id', [email]);
  return { id: rows[0].id as string, email };
}
/** An active product with at least `minStock`, price under `maxPrice` centavos. */
async function product(minStock: number, maxPrice = 1e9, skip: string[] = []) {
  const { rows } = await su.query(
    'select id, name, price_cents, stock from public.products where is_active and stock >= $1 and price_cents < $2 and not (id = any($3::uuid[])) order by price_cents limit 1',
    [minStock, maxPrice, skip],
  );
  assert.ok(rows[0], 'seed has a matching product');
  return rows[0] as { id: string; name: string; price_cents: number; stock: number };
}

let buyer: { id: string; email: string };
before(async () => {
  buyer = await newUser('pg-buyer@example.com');
});
after(async () => {
  await server.end();
  await su.end();
});

test('full flow: checkout → Stripe → webhook → paid, stock lowered once, address saved', async () => {
  const a = await product(3);
  const b = await product(1, 1e9, [a.id]);
  const [stockA, stockB] = [await stockOf(a.id), await stockOf(b.id)];
  const page = fakeStripePage();

  const res = await startCheckoutCore({ repo: pgRepo, sessions: page.sessions, siteUrl: 'http://localhost:3000' }, buyer, [
    { productId: a.id, qty: 2 },
    { productId: b.id, qty: 1 },
  ]);
  assert.ok(res.ok, JSON.stringify(res));
  if (!res.ok) return;

  const order = await orderRow(res.orderId);
  const subtotal = a.price_cents * 2 + b.price_cents;
  assert.equal(order.status, 'pending');
  assert.equal(order.user_id, buyer.id);
  assert.equal(order.subtotal_cents, subtotal);
  assert.equal(order.shipping_cents, subtotal >= FREE_SHIPPING_MIN_CENTS ? 0 : SHIPPING_FEE_CENTS);
  assert.match(order.stripe_session_id, /^cs_test_pg/);

  // What Stripe will charge == what the DB says
  const p = page.created[0];
  const stripeTotal = p.line_items!.reduce((s, l) => s + l.price_data!.unit_amount! * l.quantity!, 0) + p.shipping_options![0].shipping_rate_data!.fixed_amount!.amount;
  assert.equal(stripeTotal, order.total_cents);

  const first = await webhook('checkout.session.completed', order.stripe_session_id, order);
  assert.deepEqual(first, { status: 200, body: { received: true, outcome: 'marked_paid' } });
  const paid = await orderRow(order.id);
  assert.equal(paid.status, 'paid');
  assert.ok(paid.paid_at);
  assert.match(paid.stripe_payment_intent, /^pi_test_/);
  assert.equal(paid.stock_issue, false);
  assert.equal(paid.shipping_address.city, 'Manila');
  assert.equal(await stockOf(a.id), stockA - 2);
  assert.equal(await stockOf(b.id), stockB - 1);

  // Stripe retries the same event
  assert.equal((await webhook('checkout.session.completed', order.stripe_session_id, order)).body.outcome, 'already_processed');
  assert.equal(await stockOf(a.id), stockA - 2);
});

test('not enough stock: real SQL error becomes a friendly message, no order saved', async () => {
  const a = await product(1);
  await su.query('update public.products set stock = 1 where id = $1', [a.id]);
  const before = (await su.query('select count(*)::int as n from public.orders')).rows[0].n;
  const res = await startCheckoutCore({ repo: pgRepo, sessions: fakeStripePage().sessions, siteUrl: 'http://x' }, buyer, [{ productId: a.id, qty: 2 }]);
  assert.deepEqual(res, { ok: false, code: 'out_of_stock', message: `Not enough stock for ${a.name}` });
  assert.equal((await su.query('select count(*)::int as n from public.orders')).rows[0].n, before);
});

test('hidden product rejected by the database itself (P0001)', async () => {
  const a = await product(1);
  await su.query('update public.products set is_active = false where id = $1', [a.id]);
  try {
    await assert.rejects(pgRepo.createPendingOrder(buyer.id, [{ productId: a.id, qty: 1 }], 0), (e: unknown) => e instanceof CheckoutError && e.code === 'unavailable');
  } finally {
    await su.query('update public.products set is_active = true where id = $1', [a.id]);
  }
});

test('expired session cancels the order; a late "paid" event is flagged, stock untouched', async () => {
  const a = await product(1);
  const page = fakeStripePage();
  const res = await startCheckoutCore({ repo: pgRepo, sessions: page.sessions, siteUrl: 'http://x' }, buyer, [{ productId: a.id, qty: 1 }]);
  assert.ok(res.ok);
  if (!res.ok) return;
  const order = await orderRow(res.orderId);
  const stock = await stockOf(a.id);
  assert.equal((await webhook('checkout.session.expired', order.stripe_session_id, order, { payment_status: 'unpaid' })).body.outcome, 'cancelled');
  assert.equal((await orderRow(order.id)).status, 'cancelled');
  assert.equal((await webhook('checkout.session.completed', order.stripe_session_id, order)).body.outcome, 'paid_but_cancelled');
  assert.equal((await orderRow(order.id)).status, 'cancelled');
  assert.equal(await stockOf(a.id), stock);
});

test('two buyers, one unit left: both may pay; second order gets stock_issue, stock never below 0', async () => {
  const a = await product(1, 1e9);
  await su.query('update public.products set stock = 1 where id = $1', [a.id]);
  const other = await newUser('pg-buyer-2@example.com');
  const r1 = await startCheckoutCore({ repo: pgRepo, sessions: fakeStripePage().sessions, siteUrl: 'http://x' }, buyer, [{ productId: a.id, qty: 1 }]);
  const r2 = await startCheckoutCore({ repo: pgRepo, sessions: fakeStripePage().sessions, siteUrl: 'http://x' }, other, [{ productId: a.id, qty: 1 }]);
  assert.ok(r1.ok && r2.ok);
  if (!r1.ok || !r2.ok) return;
  const [o1, o2] = [await orderRow(r1.orderId), await orderRow(r2.orderId)];
  // both webhooks at the same time
  const [w1, w2] = await Promise.all([
    webhook('checkout.session.completed', o1.stripe_session_id, o1),
    webhook('checkout.session.completed', o2.stripe_session_id, o2),
  ]);
  assert.equal(w1.body.outcome, 'marked_paid');
  assert.equal(w2.body.outcome, 'marked_paid');
  assert.equal(await stockOf(a.id), 0);
  const flags = [(await orderRow(o1.id)).stock_issue, (await orderRow(o2.id)).stock_issue].sort();
  assert.deepEqual(flags, [false, true], 'exactly one order is flagged for the admin');
});

test('customers cannot write the server-only order fields (grants + RLS)', async () => {
  const c = await su.connect();
  try {
    const { rows } = await su.query(`select id from public.orders where user_id = $1 limit 1`, [buyer.id]);
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [buyer.id]);
    await c.query('set local role authenticated');
    await assert.rejects(c.query(`update public.orders set stripe_session_id = 'cs_test_fake' where id = $1`, [rows[0].id]), /permission denied/);
    await c.query('rollback');
    await c.query('begin');
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [buyer.id]);
    await c.query('set local role authenticated');
    await assert.rejects(c.query(`select public.mark_order_paid($1, 'cs_test_x')`, [rows[0].id]), /permission denied/);
    await c.query('rollback');
  } finally {
    c.release();
  }
});
