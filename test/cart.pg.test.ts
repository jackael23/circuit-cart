// End-to-end on a REAL local Postgres 16 with all migrations (M1, M5, M3) and the seed.
// Every cart query runs like PostgREST does it: role `authenticated` + the user's JWT claims,
// so RLS and the new cart functions are really in play. The checkout part uses the service role
// like the M4 server code does.
// Run with test/run_pg_cart_test.sh (local test server only, NEVER Supabase).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { getCartCore, mergeGuestCartCore, addToCartCore, updateCartItemCore, removeFromCartCore, type CartDeps } from '../src/lib/cart/cart';
import { cartErrorFromDb, type CartRepo, type StoredCartLine } from '../src/lib/cart/repo';
import { CartError } from '../src/lib/cart/types';

const CONN = process.env.PG_TEST_URL ?? 'postgres://postgres@localhost:5432/cc_test';
const ANA = '00000000-0000-4000-8000-0000000000a1';
const BEN = '00000000-0000-4000-8000-0000000000b2';
const su = new pg.Pool({ connectionString: CONN, max: 4 });

async function as<T extends pg.QueryResultRow>(role: 'authenticated' | 'anon' | 'service_role', userId: string | null, sql: string, params: unknown[] = []) {
  const c = await su.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('role', $1, true), set_config('request.jwt.claims', $2, true)`, [
      role,
      JSON.stringify(userId ? { sub: userId, role } : { role }),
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
const asUser = <T extends pg.QueryResultRow>(u: string, sql: string, p: unknown[] = []) => as<T>('authenticated', u, sql, p);

/** CartRepo over SQL as one user: same calls as supabaseCartRepo (RPC + RLS-filtered table). */
function pgCartRepo(userId: string): CartRepo {
  const run = async <T>(fn: () => Promise<T>) => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof CartError) throw e;
      throw cartErrorFromDb(e as { code?: string });
    }
  };
  return {
    listLines: (uid) =>
      run(async () => {
        const r = await asUser<{ product_id: string; qty: number; product: StoredCartLine['product'] }>(
          userId,
          // same as the PostgREST embed: LEFT join, product row only if RLS lets the user see it
          `select c.product_id, c.qty,
                  (select to_jsonb(x) from (select p.id, p.slug, p.name, p.brand, p.price_cents, p.compare_at_cents, p.stock, p.images, p.is_active
                                            from public.products p where p.id = c.product_id) x) as product
           from public.cart_items c where c.user_id = $1 order by c.added_at, c.product_id`,
          [uid],
        );
        return r.rows.map((row) => ({ productId: row.product_id, qty: row.qty, product: row.product }));
      }),
    addItem: (id, qty) => run(async () => (await asUser<{ q: number }>(userId, 'select public.cart_add_item($1, $2) as q', [id, qty])).rows[0].q),
    setQty: (id, qty) => run(async () => (await asUser<{ q: number }>(userId, 'select public.cart_set_qty($1, $2) as q', [id, qty])).rows[0].q),
    removeItem: (uid, id) => run(async () => void (await asUser(userId, 'delete from public.cart_items where user_id = $1 and product_id = $2', [uid, id]))),
    clear: (uid) => run(async () => void (await asUser(userId, 'delete from public.cart_items where user_id = $1', [uid]))),
    mergeGuest: (lines) =>
      run(async () =>
        (
          await asUser<{ product_id: string; qty: number; result: never }>(userId, 'select * from public.cart_merge_guest($1::jsonb)', [
            JSON.stringify(lines.map((l) => ({ product_id: l.productId, qty: l.qty }))),
          ])
        ).rows.map((r) => ({ productId: r.product_id, qty: r.qty, result: r.result })),
      ),
  };
}
const depsFor = (userId: string): CartDeps => ({ currentUser: async () => ({ id: userId, email: null }), repo: pgCartRepo(userId), log: () => {} });

let P: { big: string; small: string; zero: string; hidden: string; spare: string[] };
const stockOf = async (id: string) => (await su.query<{ stock: number }>('select stock from public.products where id = $1', [id])).rows[0].stock;
const cartOf = async (u: string) =>
  Object.fromEntries((await su.query<{ product_id: string; qty: number }>('select product_id, qty from public.cart_items where user_id = $1', [u])).rows.map((r) => [r.product_id, r.qty]));

before(async () => {
  await su.query(`insert into auth.users (id, email) values ($1, 'ana@test.local'), ($2, 'ben@test.local')`, [ANA, BEN]);
  const ids = (await su.query<{ id: string }>('select id from public.products where is_active order by id')).rows.map((r) => r.id);
  P = { big: ids[0], small: ids[1], zero: ids[2], hidden: ids[3], spare: ids.slice(4) };
  await su.query('update public.products set stock = 20 where id = $1', [P.big]);
  await su.query('update public.products set stock = 3 where id = $1', [P.small]);
  await su.query('update public.products set stock = 0 where id = $1', [P.zero]);
  await su.query('update public.products set is_active = false where id = $1', [P.hidden]);
});
after(() => su.end());

test('add / set / remove through the real functions, as the user (RLS on)', async () => {
  const d = depsFor(ANA);
  const a1 = await addToCartCore(d, P.big, 2);
  assert.ok(a1.ok, JSON.stringify(a1));
  const a2 = await addToCartCore(d, P.big, 3);
  assert.ok(a2.ok && a2.data.lines[0].qty === 5);
  const capped = await addToCartCore(d, P.small, 9);
  assert.ok(capped.ok && capped.message === 'Only 3 available. Your cart has 3.', JSON.stringify(capped));
  const set = await updateCartItemCore(d, P.big, 7);
  assert.ok(set.ok);
  assert.deepEqual(await cartOf(ANA), { [P.big]: 7, [P.small]: 3 });
  assert.equal(set.ok && set.data.itemCount, 10);
  const rm = await removeFromCartCore(d, P.small);
  assert.ok(rm.ok && rm.data.lines.length === 1);
  const zero = await updateCartItemCore(d, P.big, 0);
  assert.ok(zero.ok && zero.data.lines.length === 0);
});

test('database refuses: hidden, out of stock, bad qty, not in cart', async () => {
  const d = depsFor(ANA);
  const r1 = await addToCartCore(d, P.hidden, 1);
  assert.ok(!r1.ok && r1.code === 'unavailable', JSON.stringify(r1));
  const r2 = await addToCartCore(d, P.zero, 1);
  assert.ok(!r2.ok && r2.code === 'out_of_stock');
  const r3 = await updateCartItemCore(d, P.big, 5);
  assert.ok(!r3.ok && r3.code === 'not_found');
  await assert.rejects(asUser(ANA, 'select public.cart_add_item($1, 100)', [P.big]), { code: '22023' });
  await assert.rejects(asUser(ANA, 'select public.cart_set_qty($1, -1)', [P.big]), { code: '22023' });
  assert.deepEqual(await cartOf(ANA), {}, 'nothing was saved');
});

test('cart_full really fires at 50 different products', async () => {
  // Make enough products for the test (as superuser), then fill Ana's cart to 50.
  const cat = (await su.query<{ id: number }>('select id from public.categories limit 1')).rows[0].id;
  const made = await su.query<{ id: string }>(
    `insert into public.products (slug, name, brand, price_cents, stock, category_id)
     select 'cart-test-' || g, 'Cart Test ' || g, 'Test', 100, 5, $1 from generate_series(1, 51) g returning id`,
    [cat],
  );
  const ids = made.rows.map((r) => r.id);
  for (const id of ids.slice(0, 50)) await asUser(ANA, 'select public.cart_add_item($1, 1)', [id]);
  const full = await addToCartCore(depsFor(ANA), ids[50], 1);
  assert.ok(!full.ok && full.code === 'cart_full', JSON.stringify(full));
  const again = await addToCartCore(depsFor(ANA), ids[0], 1); // existing line can still grow
  assert.ok(again.ok);
  const merged = await mergeGuestCartCore(depsFor(ANA), [{ productId: ids[50], qty: 1 }]);
  assert.ok(merged.ok && merged.data.merged[0].result === 'cart_full');
  await su.query('delete from public.cart_items where user_id = $1', [ANA]);
  await su.query(`delete from public.products where slug like 'cart-test-%'`);
});

test('RLS: Ben cannot see, change, add to, or empty Ana\'s cart', async () => {
  await asUser(ANA, 'select public.cart_add_item($1, 2)', [P.big]);
  const benView = await getCartCore(depsFor(BEN));
  assert.ok(benView.ok && benView.data.lines.length === 0);
  // direct SQL as Ben, aimed at Ana's rows
  assert.equal((await asUser(BEN, 'select * from public.cart_items where user_id = $1', [ANA])).rowCount, 0);
  assert.equal((await asUser(BEN, 'update public.cart_items set qty = 99 where user_id = $1', [ANA])).rowCount, 0);
  assert.equal((await asUser(BEN, 'delete from public.cart_items where user_id = $1', [ANA])).rowCount, 0);
  await assert.rejects(asUser(BEN, 'insert into public.cart_items (user_id, product_id, qty) values ($1, $2, 1)', [ANA, P.small]), { code: '42501' });
  // removeFromCartCore for Ben uses Ben's id: Ana's line stays
  await removeFromCartCore(depsFor(BEN), P.big);
  assert.deepEqual(await cartOf(ANA), { [P.big]: 2 });
  await su.query('delete from public.cart_items');
});

test('not logged in (anon role) cannot call the cart functions', async () => {
  await assert.rejects(as('anon', null, 'select public.cart_add_item($1, 1)', [P.big]), { code: '42501' });
  await assert.rejects(as('anon', null, `select * from public.cart_merge_guest('[]'::jsonb)`), { code: '42501' });
  // authenticated role but no user id in the token → refused inside the function
  await assert.rejects(as('authenticated', null, 'select public.cart_add_item($1, 1)', [P.big]), { code: '42501' });
});

test('merge after login: larger qty wins, capped, hidden/zero reported, junk ignored, twice = same', async () => {
  await asUser(ANA, 'select public.cart_add_item($1, 4)', [P.big]);
  const guest = [
    { productId: P.big, qty: 2 }, // account has 4 → stays 4
    { productId: P.small, qty: 9 }, // stock 3 → capped
    { productId: P.zero, qty: 1 },
    { productId: P.hidden, qty: 1 },
    { productId: 'not-a-uuid', qty: 1 },
  ];
  const r1 = await mergeGuestCartCore(depsFor(ANA), guest);
  assert.ok(r1.ok, JSON.stringify(r1));
  const byId = Object.fromEntries(r1.data.merged.map((m) => [m.productId, m.result]));
  assert.deepEqual(byId, { [P.big]: 'merged', [P.small]: 'capped', [P.zero]: 'out_of_stock', [P.hidden]: 'unavailable' });
  assert.equal(r1.data.dropped, 1);
  assert.deepEqual(await cartOf(ANA), { [P.big]: 4, [P.small]: 3 });
  assert.equal(r1.data.cart.subtotalCents > 0, true);

  const r2 = await mergeGuestCartCore(depsFor(ANA), guest);
  assert.ok(r2.ok);
  assert.deepEqual(await cartOf(ANA), { [P.big]: 4, [P.small]: 3 }, 'second merge changes nothing');

  // DB itself skips bad lines even if the server code were bypassed
  const raw = await asUser<{ product_id: string }>(ANA, `select * from public.cart_merge_guest($1::jsonb)`, [
    JSON.stringify([{ product_id: P.big, qty: 0 }, { product_id: P.big, qty: 500 }, { product_id: null, qty: 1 }]),
  ]);
  assert.equal(raw.rowCount, 0);
  await assert.rejects(asUser(ANA, `select * from public.cart_merge_guest('{"a":1}'::jsonb)`), { code: '22023' });
  await su.query('delete from public.cart_items');
});

test('cart view: product hidden after it was added → line shows as unavailable, not in checkoutLines', async () => {
  await asUser(ANA, 'select public.cart_add_item($1, 1)', [P.big]);
  await asUser(ANA, 'select public.cart_add_item($1, 1)', [P.small]);
  await su.query('update public.products set is_active = false where id = $1', [P.small]);
  const r = await getCartCore(depsFor(ANA));
  assert.ok(r.ok);
  const small = r.data.lines.find((l) => l.productId === P.small)!;
  assert.equal(small.status, 'unavailable');
  assert.equal(small.product, null, 'RLS hides the product row');
  assert.deepEqual(r.data.checkoutLines, [{ productId: P.big, qty: 1 }]);
  assert.equal(r.data.hasProblems, true);
  await su.query('update public.products set is_active = true where id = $1', [P.small]);
  await su.query('delete from public.cart_items');
});

test('after payment (M4 webhook): bought items leave the cart; extra qty stays; unpaid order changes nothing', async () => {
  await asUser(ANA, 'select public.cart_set_qty($1, 0)', [P.big]);
  await asUser(ANA, 'select public.cart_add_item($1, 5)', [P.big]); // will buy 2 of 5
  await asUser(ANA, 'select public.cart_add_item($1, 1)', [P.small]); // will buy 1 of 1
  await asUser(ANA, 'select public.cart_add_item($1, 2)', [P.spare[0]]); // not bought
  await asUser(BEN, 'select public.cart_add_item($1, 1)', [P.small]); // Ben's cart untouched

  const items = JSON.stringify([{ product_id: P.big, qty: 2 }, { product_id: P.small, qty: 1 }]);
  const orderId = (await as<{ id: string }>('service_role', null, 'select public.create_pending_order($1, $2::jsonb, 15000) as id', [ANA, items])).rows[0].id;
  assert.deepEqual(await cartOf(ANA), { [P.big]: 5, [P.small]: 1, [P.spare[0]]: 2 }, 'pending order: cart unchanged');

  const stockBefore = await stockOf(P.big);
  const paid = await as<{ ok: boolean }>('service_role', null, 'select public.mark_order_paid($1, $2) as ok', [orderId, 'cs_test_cart123456']);
  assert.equal(paid.rows[0].ok, true);
  assert.equal(await stockOf(P.big), stockBefore - 2, 'M4 stock update still works');
  assert.deepEqual(await cartOf(ANA), { [P.big]: 3, [P.spare[0]]: 2 });
  assert.deepEqual(await cartOf(BEN), { [P.small]: 1 });

  // webhook retry: nothing more happens
  await as('service_role', null, 'select public.mark_order_paid($1, $2)', [orderId, 'cs_test_cart123456']);
  assert.deepEqual(await cartOf(ANA), { [P.big]: 3, [P.spare[0]]: 2 });

  // expired checkout (pending → cancelled): cart stays
  const o2 = (await as<{ id: string }>('service_role', null, 'select public.create_pending_order($1, $2::jsonb) as id', [ANA, JSON.stringify([{ product_id: P.spare[0], qty: 2 }])])).rows[0].id;
  await as('service_role', null, `update public.orders set status = 'cancelled' where id = $1`, [o2]);
  assert.deepEqual(await cartOf(ANA), { [P.big]: 3, [P.spare[0]]: 2 });

  // admin moves the paid order on: cart not touched again
  await su.query(`update public.orders set status = 'shipped' where id = $1`, [orderId]);
  assert.deepEqual(await cartOf(ANA), { [P.big]: 3, [P.spare[0]]: 2 });
});

test('customer cannot call the trigger function directly', async () => {
  await assert.rejects(asUser(ANA, 'select public.clear_cart_after_payment()'), (e: { code?: string }) => e.code === '42501' || e.code === '0A000');
});
