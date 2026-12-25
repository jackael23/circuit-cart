// End-to-end on a REAL local Postgres 16 with all migrations (M1 + M5) and the seed.
// Every query runs like PostgREST does it: role `authenticated` + the user's JWT claims,
// so RLS, the storage policies and the new order-status triggers are really in play.
// Run with test/run_pg_admin_test.sh (local test server only, NEVER Supabase).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import type { AdminAuth } from '../src/lib/admin/auth';
import { productErrorFromDb, type AdminRepo, type ProductRow } from '../src/lib/admin/repo';
import type { AdminDeps } from '../src/lib/admin/run';
import { AdminError } from '../src/lib/admin/types';
import {
  createProductCore,
  deleteProductCore,
  removeProductImageCore,
  setProductActiveCore,
  updateProductCore,
  uploadProductImageCore,
} from '../src/lib/admin/products';
import { getAdminDashboardCore, updateOrderStatusCore } from '../src/lib/admin/orders';
import type { OrderStatus, UserRole } from '../src/types/db';

const CONN = process.env.PG_TEST_URL ?? 'postgres://postgres@localhost:5432/cc_test';
const BASE = 'http://supabase.test';
const ADMIN = '00000000-0000-4000-8000-0000000000ad';
const CUSTOMER = '00000000-0000-4000-8000-00000000000c';
const su = new pg.Pool({ connectionString: CONN, max: 3 });

/** Runs one statement as a signed-in user, the way PostgREST does. */
async function asUser<T extends pg.QueryResultRow>(userId: string, sql: string, params: unknown[] = []) {
  const c = await su.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('role', 'authenticated', true), set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
    const r = await c.query<T>(sql, params);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  } finally {
    c.release();
  }
}

const COLS = 'id, slug, name, brand, description, specs, price_cents, compare_at_cents, stock, category_id, images, is_active, is_featured, created_at::text, updated_at::text';

/** AdminRepo over plain SQL as the given user (same behaviour as supabaseAdminRepo). */
function pgRepo(userId: string): AdminRepo {
  const q = <T extends pg.QueryResultRow>(sql: string, p: unknown[] = []) => asUser<T>(userId, sql, p);
  const wrap = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof AdminError) throw e;
      throw productErrorFromDb(e as { code?: string; message?: string });
    }
  };
  return {
    getProduct: (id) => wrap(async () => (await q<ProductRow>(`select ${COLS} from public.products where id = $1`, [id])).rows[0] ?? null),
    insertProduct: (i) =>
      wrap(async () => {
        const r = await q<ProductRow>(
          `insert into public.products (name, slug, brand, description, specs, price_cents, compare_at_cents, stock, category_id, is_active, is_featured)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning ${COLS}`,
          [i.name, i.slug, i.brand, i.description, JSON.stringify(i.specs), i.price_cents, i.compare_at_cents, i.stock, i.category_id, i.is_active, i.is_featured],
        );
        if (r.rowCount === 0) throw new AdminError('forbidden', 'no row');
        return r.rows[0];
      }),
    updateProduct: (id, patch, expected) =>
      wrap(async () => {
        const sets: string[] = [];
        const vals: unknown[] = [id];
        for (const [k, v] of Object.entries(patch)) {
          vals.push(k === 'specs' ? JSON.stringify(v) : v);
          sets.push(`${k} = $${vals.length}`);
        }
        let where = 'id = $1';
        if (expected) {
          vals.push(expected);
          where += ` and updated_at = $${vals.length}::timestamptz`;
        }
        const r = await q<ProductRow>(`update public.products set ${sets.join(', ')} where ${where} returning ${COLS}`, vals);
        return r.rows[0] ?? null;
      }),
    productHasOrders: async (id) => (await q('select 1 from public.order_items where product_id = $1 limit 1', [id])).rowCount! > 0,
    deleteProduct: (id) => wrap(async () => (await q('delete from public.products where id = $1 returning id', [id])).rowCount! > 0),
    uploadImage: async (path) => {
      try {
        await q(`insert into storage.objects (bucket_id, name) values ('product-images', $1)`, [path]);
      } catch (e) {
        if ((e as { code?: string }).code === '42501') throw new AdminError('forbidden', 'You do not have access to upload images.');
        throw e;
      }
    },
    removeImages: async (paths) => {
      await q(`delete from storage.objects where bucket_id = 'product-images' and name = any($1)`, [paths]);
    },
    publicImageUrl: (path) => `${BASE}/storage/v1/object/public/product-images/${path}`,
    storageBaseUrl: () => BASE,
    setOrderStatus: async (id, from, to) => {
      try {
        const r = await q(`update public.orders set status = $3 where id = $1 and status = $2 returning id`, [id, from, to]);
        return r.rowCount! > 0 ? 'ok' : 'conflict';
      } catch (e) {
        if ((e as { code?: string }).code === 'P0003') throw new AdminError('invalid_status', `Cannot change an order from ${from} to ${to}.`);
        throw e;
      }
    },
    salesByDay: async (days) =>
      (await q<{ day: string; orders: string; revenue_cents: string }>('select day::text, orders, revenue_cents from public.sales_by_day($1)', [days])).rows.map((r) => ({
        day: r.day,
        orders: Number(r.orders),
        revenueCents: Number(r.revenue_cents),
      })),
    orderCounts: async () =>
      (await q<{ status: OrderStatus; orders: string; stock_issues: string }>('select * from public.admin_order_counts()')).rows.map((r) => ({
        status: r.status,
        orders: Number(r.orders),
        stockIssues: Number(r.stock_issues),
      })),
    lowStock: async (threshold, limit) =>
      (await q<ProductRow>('select id, name, slug, stock, is_active from public.products where stock <= $1 order by stock, name limit $2', [threshold, limit])).rows,
  };
}

function authFor(userId: string): AdminAuth {
  return {
    async currentUser() {
      return { id: userId, email: null };
    },
    async roleOf(id) {
      const r = await asUser<{ role: UserRole }>(id, 'select role from public.profiles where id = $1', [id]);
      return r.rows[0]?.role ?? null;
    },
  };
}

const depsFor = (userId: string): AdminDeps => ({ auth: authFor(userId), repo: pgRepo(userId), log: () => {} });
/** A customer whose app-level role check was somehow skipped: only RLS stands in the way. */
const bypass = (userId: string): AdminDeps => ({ ...depsFor(userId), auth: { currentUser: async () => ({ id: userId, email: null }), roleOf: async () => 'admin' } });

const PNG = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])]);
const stock = async (id: string) => (await su.query('select stock from public.products where id = $1', [id])).rows[0].stock as number;
const status = async (id: string) => (await su.query('select status from public.orders where id = $1', [id])).rows[0].status as OrderStatus;

/** A real order through the M1 checkout functions (as the server), then paid via the webhook function. */
async function paidOrder(slug: string, qty: number) {
  const p = (await su.query('select id from public.products where slug = $1', [slug])).rows[0].id as string;
  const c = await su.connect();
  try {
    await c.query('set role service_role');
    const id = (await c.query('select public.create_pending_order($1, $2::jsonb, 0) as id', [CUSTOMER, JSON.stringify([{ product_id: p, qty }])])).rows[0].id as string;
    await c.query('select public.mark_order_paid($1, $2, null)', [id, `cs_test_${id.replace(/-/g, '')}`]);
    return { orderId: id, productId: p };
  } finally {
    await c.query('reset role');
    c.release();
  }
}

before(async () => {
  await su.query(`insert into auth.users (id, email) values ($1, 'ana@test.local'), ($2, 'carl@test.local')`, [ADMIN, CUSTOMER]);
  await su.query(`update public.profiles set role = 'admin' where id = $1`, [ADMIN]);
});
after(() => su.end());

const form = (over: Record<string, string> = {}) => ({
  name: 'Bituin Smart Plug Mini', brand: 'Bituin', description: 'Wi-Fi plug.', price: '599', compareAt: '799',
  stock: '3', categoryId: '5', specs: 'Wi-Fi: 2.4 GHz\nMax load: 10 A', isActive: 'on', ...over,
});

test('admin: create → edit → upload image → remove image → hide → delete (real RLS + storage policy)', async () => {
  const d = depsFor(ADMIN);
  const created = await createProductCore(d, form());
  assert.ok(created.ok, JSON.stringify(created));
  const id = created.data.id;
  assert.equal(created.data.slug, 'bituin-smart-plug-mini');
  assert.deepEqual(created.data.specs, { 'Wi-Fi': '2.4 GHz', 'Max load': '10 A' });

  const edited = await updateProductCore(d, id, form({ price: '549', stock: '40' }), created.data.updated_at);
  assert.ok(edited.ok, JSON.stringify(edited));
  assert.equal(edited.data.price_cents, 54900);
  const stale = await updateProductCore(d, id, form({ price: '1' }), created.data.updated_at);
  assert.ok(!stale.ok && stale.code === 'conflict', 'old form cannot overwrite the newer edit');

  const up = await uploadProductImageCore(d, id, PNG);
  assert.ok(up.ok, JSON.stringify(up));
  assert.equal((await su.query(`select count(*)::int as n from storage.objects where name like $1`, [`${id}/%`])).rows[0].n, 1);
  const rm = await removeProductImageCore(d, id, up.data.url);
  assert.ok(rm.ok && rm.data.images.length === 0);
  assert.equal((await su.query(`select count(*)::int as n from storage.objects where name like $1`, [`${id}/%`])).rows[0].n, 0);

  const hidden = await setProductActiveCore(d, id, false);
  assert.ok(hidden.ok && !hidden.data.is_active);
  const c = await su.connect();
  await c.query('begin; set local role anon');
  const anonSees = (await c.query('select count(*)::int as n from public.products where id = $1', [id])).rows[0].n;
  await c.query('rollback');
  c.release();
  assert.equal(anonSees, 0, 'hidden product is not visible to shoppers');

  const dup = await createProductCore(d, form());
  assert.ok(!dup.ok && dup.code === 'slug_taken', 'unique slug from the real DB error');
  const badCat = await createProductCore(d, form({ slug: 'x-plug', categoryId: '999' }));
  assert.ok(!badCat.ok && badCat.code === 'invalid_input' && !!badCat.fieldErrors?.categoryId);

  const del = await deleteProductCore(d, id);
  assert.ok(del.ok);
  assert.equal((await su.query('select count(*)::int as n from public.products where id = $1', [id])).rows[0].n, 0);
});

test('customer is refused by the role check, and by RLS even if the check were skipped', async () => {
  const before = (await su.query('select count(*)::int as n from public.products')).rows[0].n;
  const r = await createProductCore(depsFor(CUSTOMER), form({ slug: 'hack-1' }));
  assert.ok(!r.ok && r.code === 'forbidden');

  const target = (await su.query(`select id, price_cents from public.products where slug = 'alon-buds-lite'`)).rows[0];
  const viaBypass = await createProductCore(bypass(CUSTOMER), form({ slug: 'hack-2' }));
  assert.ok(!viaBypass.ok && viaBypass.code === 'forbidden', `RLS blocks insert: ${JSON.stringify(viaBypass)}`);
  const edit = await updateProductCore(bypass(CUSTOMER), target.id, form({ name: 'Hacked', price: '1' }));
  assert.ok(!edit.ok, 'RLS: update matches no row');
  const upload = await uploadProductImageCore(bypass(CUSTOMER), target.id, PNG);
  assert.ok(!upload.ok);
  const del = await deleteProductCore(bypass(CUSTOMER), target.id);
  assert.ok(!del.ok);

  assert.equal((await su.query('select count(*)::int as n from public.products')).rows[0].n, before);
  assert.equal((await su.query('select price_cents from public.products where id = $1', [target.id])).rows[0].price_cents, target.price_cents);
});

test('product with orders cannot be deleted (has_orders); hiding still works', async () => {
  const { productId } = await paidOrder('kidlat-65w-gan-charger', 1);
  const d = depsFor(ADMIN);
  const r = await deleteProductCore(d, productId);
  assert.ok(!r.ok && r.code === 'has_orders');
  const h = await setProductActiveCore(d, productId, false);
  assert.ok(h.ok);
  await su.query('update public.products set is_active = true where id = $1', [productId]);
});

test('order: paid → shipped → delivered by admin; database refuses skips even via direct SQL', async () => {
  const { orderId } = await paidOrder('alon-buds-lite', 2);
  const d = depsFor(ADMIN);
  assert.ok((await updateOrderStatusCore(d, orderId, 'paid', 'shipped')).ok);
  const again = await updateOrderStatusCore(d, orderId, 'paid', 'shipped');
  assert.ok(!again.ok && again.code === 'conflict', 'double click / two admins');
  assert.ok((await updateOrderStatusCore(d, orderId, 'shipped', 'delivered')).ok);
  assert.equal(await status(orderId), 'delivered');

  // straight to the database as the admin (what a REST call could try)
  await assert.rejects(asUser(ADMIN, `update public.orders set status = 'pending' where id = $1`, [orderId]), /cannot change order from delivered to pending/);
  const { orderId: o2 } = await paidOrder('alon-buds-lite', 1);
  await assert.rejects(asUser(ADMIN, `update public.orders set status = 'delivered' where id = $1`, [o2]), /cannot change order from paid to delivered/);
});

test('admin cannot mark an unpaid order paid (would skip the stock update); webhook still can', async () => {
  const p = (await su.query(`select id from public.products where slug = 'alon-buds-lite'`)).rows[0].id;
  const c = await su.connect();
  await c.query('set role service_role');
  const id = (await c.query('select public.create_pending_order($1, $2::jsonb, 0) as id', [CUSTOMER, JSON.stringify([{ product_id: p, qty: 1 }])])).rows[0].id;
  await c.query('reset role');
  c.release();

  await assert.rejects(asUser(ADMIN, `update public.orders set status = 'paid' where id = $1`, [id]), /only the payment webhook/);
  const viaApp = await updateOrderStatusCore(depsFor(ADMIN), id, 'pending', 'paid');
  assert.ok(!viaApp.ok && viaApp.code === 'invalid_status');

  const before = await stock(p);
  await su.query(`select public.mark_order_paid($1, 'cs_test_webhookstillworks01', null)`, [id]);
  assert.equal(await status(id), 'paid');
  assert.equal(await stock(p), before - 1, 'webhook path unchanged (M4)');
});

test('the M4 webhook cancel (service_role) still works: pending → cancelled', async () => {
  const p = (await su.query(`select id from public.products where slug = 'alon-buds-lite'`)).rows[0].id;
  const c = await su.connect();
  await c.query('set role service_role');
  const id = (await c.query('select public.create_pending_order($1, $2::jsonb, 0) as id', [CUSTOMER, JSON.stringify([{ product_id: p, qty: 1 }])])).rows[0].id;
  const r = await c.query(`update public.orders set status = 'cancelled' where id = $1 and status = 'pending' returning id`, [id]);
  await c.query('reset role');
  c.release();
  assert.equal(r.rowCount, 1);
});

test('cancel a PAID order → stock comes back; not when stock_issue is set', async () => {
  const { orderId, productId } = await paidOrder('alon-over-ear-700', 3);
  const before = await stock(productId);
  const r = await updateOrderStatusCore(depsFor(ADMIN), orderId, 'paid', 'cancelled');
  assert.ok(r.ok && /Stripe dashboard/.test(r.message!));
  assert.equal(await stock(productId), before + 3);

  const { orderId: o2, productId: p2 } = await paidOrder('alon-over-ear-700', 1);
  await su.query('update public.orders set stock_issue = true where id = $1', [o2]);
  const s2 = await stock(p2);
  assert.ok((await updateOrderStatusCore(depsFor(ADMIN), o2, 'paid', 'cancelled')).ok);
  assert.equal(await stock(p2), s2, 'stock_issue orders are fixed by hand');
});

test('customer cannot change order status (role check + RLS + column grant)', async () => {
  const { orderId } = await paidOrder('alon-buds-lite', 1);
  const r = await updateOrderStatusCore(depsFor(CUSTOMER), orderId, 'paid', 'shipped');
  assert.ok(!r.ok && r.code === 'forbidden');
  const viaBypass = await updateOrderStatusCore(bypass(CUSTOMER), orderId, 'paid', 'shipped');
  assert.ok(!viaBypass.ok && viaBypass.code === 'conflict', 'RLS: the update matches no row');
  assert.equal(await status(orderId), 'paid');
});

test('dashboard with real data: counts, today sales, low stock; customer only sees own counts', async () => {
  const res = await getAdminDashboardCore(depsFor(ADMIN), { days: 7, lowStockThreshold: 5 });
  assert.ok(res.ok, JSON.stringify(res));
  const db = (await su.query(`select status, count(*)::int as n from public.orders group by status`)).rows;
  for (const { status: s, n } of db) assert.equal(res.data.statusCounts[s as OrderStatus], n, s);
  const todayDb = (await su.query(
    `select count(*)::int as n, coalesce(sum(total_cents),0)::int as c from public.orders
     where status in ('paid','shipped','delivered') and (paid_at at time zone 'Asia/Manila')::date = (now() at time zone 'Asia/Manila')::date`,
  )).rows[0];
  assert.deepEqual(res.data.today, { orders: todayDb.n, revenueCents: todayDb.c });
  assert.equal(res.data.salesByDay.length, 7);
  assert.ok(res.data.lowStock.every((p) => p.stock <= 5));
  assert.ok(res.data.lowStock.length > 0, 'seed has low-stock items');

  const asCustomer = await getAdminDashboardCore(depsFor(CUSTOMER));
  assert.ok(!asCustomer.ok && asCustomer.code === 'forbidden');
  // even calling the counts function directly, a customer only counts their own orders
  const own = await asUser<{ orders: string }>(ADMIN.replace('ad', 'ee'), 'select * from public.admin_order_counts()');
  assert.equal(own.rowCount, 0);
});
