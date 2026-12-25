// Cart logic (M3) with an in-memory repo: no server, no network.
// Run: npx tsx --test test/cart.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addToCartCore,
  buildCartView,
  clearCartCore,
  getCartCore,
  mergeGuestCartCore,
  mergeMessage,
  removeFromCartCore,
  updateCartItemCore,
  type CartDeps,
} from '../src/lib/cart/cart';
import type { CartRepo, MergedLine, StoredCartLine } from '../src/lib/cart/repo';
import { CartError } from '../src/lib/cart/types';
import type { CartLine } from '../src/types/db';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const P3 = '33333333-3333-4333-8333-333333333333';
const HIDDEN = '44444444-4444-4444-8444-444444444444';
const USER = { id: 'user-1', email: 'u@test.local' };

type P = NonNullable<StoredCartLine['product']>;
const prod = (id: string, over: Partial<P> = {}): P => ({
  id,
  slug: `p-${id.slice(0, 4)}`,
  name: `Product ${id.slice(0, 1)}`,
  brand: 'Kidlat',
  price_cents: 10_000,
  compare_at_cents: null,
  stock: 10,
  images: [],
  is_active: true,
  ...over,
});

/** Behaves like the SQL functions in migration 4 (same caps and rules). */
class FakeCartRepo implements CartRepo {
  products = new Map<string, P>([
    [P1, prod(P1, { price_cents: 49_900 })],
    [P2, prod(P2, { stock: 3, price_cents: 129_900 })],
    [P3, prod(P3, { stock: 0 })],
    [HIDDEN, prod(HIDDEN, { is_active: false })],
  ]);
  cart = new Map<string, number>(); // user-1 only
  calls: string[] = [];
  failWith: CartError | Error | null = null;

  private check(id: string) {
    const p = this.products.get(id);
    if (!p || !p.is_active) throw new CartError('unavailable', 'This item is no longer available.');
    if (p.stock < 1) throw new CartError('out_of_stock', 'Sorry, this item is out of stock.');
    return p;
  }
  async listLines(userId: string) {
    this.calls.push(`list:${userId}`);
    if (this.failWith) throw this.failWith;
    return [...this.cart].map(([productId, qty]) => {
      const p = this.products.get(productId);
      return { productId, qty, product: p && p.is_active ? p : null };
    });
  }
  async addItem(id: string, qty: number) {
    this.calls.push(`add:${id}:${qty}`);
    const p = this.check(id);
    if (!this.cart.has(id) && this.cart.size >= 50) throw new CartError('cart_full', 'full');
    const now = Math.min((this.cart.get(id) ?? 0) + qty, p.stock, 99);
    this.cart.set(id, now);
    return now;
  }
  async setQty(id: string, qty: number) {
    this.calls.push(`set:${id}:${qty}`);
    if (qty === 0) {
      this.cart.delete(id);
      return 0;
    }
    const p = this.check(id);
    if (!this.cart.has(id)) throw new CartError('not_found', 'not in cart');
    const now = Math.min(qty, p.stock, 99);
    this.cart.set(id, now);
    return now;
  }
  async removeItem(userId: string, id: string) {
    this.calls.push(`remove:${userId}:${id}`);
    this.cart.delete(id);
  }
  async clear(userId: string) {
    this.calls.push(`clear:${userId}`);
    this.cart.clear();
  }
  async mergeGuest(lines: CartLine[]): Promise<MergedLine[]> {
    this.calls.push(`merge:${lines.length}`);
    const out: MergedLine[] = [];
    for (const l of [...lines].sort((a, b) => a.productId.localeCompare(b.productId))) {
      const p = this.products.get(l.productId);
      if (!p || !p.is_active) out.push({ productId: l.productId, qty: 0, result: 'unavailable' });
      else if (p.stock < 1) out.push({ productId: l.productId, qty: 0, result: 'out_of_stock' });
      else {
        const existing = this.cart.get(l.productId) ?? 0;
        const want = Math.max(existing, l.qty);
        const now = Math.min(want, p.stock, 99);
        this.cart.set(l.productId, now);
        out.push({ productId: l.productId, qty: now, result: now < want ? 'capped' : existing ? 'merged' : 'added' });
      }
    }
    return out;
  }
}

function setup(user: typeof USER | null = USER) {
  const repo = new FakeCartRepo();
  const logs: string[] = [];
  const deps: CartDeps = { currentUser: async () => user, repo, log: (m) => void logs.push(m) };
  return { repo, deps, logs };
}

test('guest (not logged in): every action → login_required, repo never touched', async () => {
  const { repo, deps } = setup(null);
  const results = [
    await getCartCore(deps),
    await addToCartCore(deps, P1, 1),
    await updateCartItemCore(deps, P1, 2),
    await removeFromCartCore(deps, P1),
    await clearCartCore(deps),
    await mergeGuestCartCore(deps, [{ productId: P1, qty: 1 }]),
  ];
  for (const r of results) assert.ok(!r.ok && r.code === 'login_required', JSON.stringify(r));
  assert.deepEqual(repo.calls, []);
});

test('currentUser throwing (Supabase down) → treated as logged out', async () => {
  const repo = new FakeCartRepo();
  const res = await getCartCore({ currentUser: async () => { throw new Error('auth down'); }, repo });
  assert.ok(!res.ok && res.code === 'login_required');
  assert.deepEqual(repo.calls, []);
});

test('add: new line, then adds up; returns the fresh cart with totals', async () => {
  const { deps } = setup();
  const r1 = await addToCartCore(deps, P1, 1);
  assert.ok(r1.ok);
  assert.equal(r1.message, undefined);
  const r2 = await addToCartCore(deps, P1.toUpperCase(), 2); // id case does not matter
  assert.ok(r2.ok);
  assert.deepEqual(r2.data.checkoutLines, [{ productId: P1, qty: 3 }]);
  assert.equal(r2.data.itemCount, 3);
  assert.equal(r2.data.subtotalCents, 3 * 49_900);
  assert.equal(r2.data.hasProblems, false);
});

test('add: default qty is 1; qty given as a string from a form also works', async () => {
  const { deps, repo } = setup();
  await addToCartCore(deps, P1);
  await addToCartCore(deps, P1, '2' as unknown as number);
  assert.equal(repo.cart.get(P1), 3);
});

test('add: more than stock → capped, with a note', async () => {
  const { deps } = setup();
  const r = await addToCartCore(deps, P2, 5);
  assert.ok(r.ok);
  assert.equal(r.data.lines[0].qty, 3);
  assert.equal(r.message, 'Only 3 available. Your cart has 3.');
  const again = await addToCartCore(deps, P2, 1);
  assert.ok(again.ok && again.message === 'Only 3 available. Your cart has 3.');
});

test('add: bad input is refused before the database', async () => {
  const { deps, repo } = setup();
  for (const [id, qty] of [
    ['not-a-uuid', 1],
    [P1, 0],
    [P1, 100],
    [P1, 1.5],
    [P1, -1],
    [P1, 'abc'],
    [null, 1],
    [{ id: P1 }, 1],
  ] as [unknown, unknown][]) {
    const r = await addToCartCore(deps, id, qty);
    assert.ok(!r.ok && r.code === 'invalid_input', `${String(id)} ${String(qty)} → ${JSON.stringify(r)}`);
  }
  assert.ok(!repo.calls.some((c) => c.startsWith('add')));
});

test('add: hidden / out-of-stock product → friendly error code', async () => {
  const { deps } = setup();
  const r1 = await addToCartCore(deps, HIDDEN, 1);
  assert.ok(!r1.ok && r1.code === 'unavailable');
  const r2 = await addToCartCore(deps, P3, 1);
  assert.ok(!r2.ok && r2.code === 'out_of_stock' && /out of stock/.test(r2.message));
});

test('update: set qty, cap to stock with a note, 0 removes; not in cart → not_found', async () => {
  const { deps, repo } = setup();
  await addToCartCore(deps, P1, 1);
  await addToCartCore(deps, P2, 1);
  const r1 = await updateCartItemCore(deps, P1, 7);
  assert.ok(r1.ok && repo.cart.get(P1) === 7 && r1.message === undefined);
  const r2 = await updateCartItemCore(deps, P2, 9);
  assert.ok(r2.ok && r2.message === 'Only 3 available. Your cart has 3.');
  const r3 = await updateCartItemCore(deps, P1, 0);
  assert.ok(r3.ok);
  assert.deepEqual(r3.data.lines.map((l) => l.productId), [P2]);
  const r4 = await updateCartItemCore(deps, P1, 2);
  assert.ok(!r4.ok && r4.code === 'not_found');
  const r5 = await updateCartItemCore(deps, P2, 100);
  assert.ok(!r5.ok && r5.code === 'invalid_input');
});

test('remove + clear use the signed-in user id', async () => {
  const { deps, repo } = setup();
  await addToCartCore(deps, P1, 1);
  await addToCartCore(deps, P2, 1);
  const r = await removeFromCartCore(deps, P1);
  assert.ok(r.ok && r.data.lines.length === 1);
  assert.ok(repo.calls.includes(`remove:user-1:${P1}`));
  const c = await clearCartCore(deps);
  assert.ok(c.ok && c.data.lines.length === 0 && c.data.itemCount === 0);
  assert.ok(repo.calls.includes('clear:user-1'));
  const bad = await removeFromCartCore(deps, 'x');
  assert.ok(!bad.ok && bad.code === 'invalid_input');
});

test('cart view: problem lines are flagged and left out of subtotal and checkoutLines', () => {
  const view = buildCartView([
    { productId: P1, qty: 2, product: prod(P1, { price_cents: 1000 }) },
    { productId: P2, qty: 5, product: prod(P2, { stock: 3 }) }, // more than stock now
    { productId: P3, qty: 1, product: prod(P3, { stock: 0 }) },
    { productId: HIDDEN, qty: 1, product: null }, // hidden/deleted (RLS)
    { productId: '55555555-5555-4555-8555-555555555555', qty: 1, product: prod(P1, { is_active: false }) }, // admin sees hidden
  ]);
  assert.deepEqual(view.lines.map((l) => l.status), ['ok', 'low_stock', 'out_of_stock', 'unavailable', 'unavailable']);
  assert.equal(view.subtotalCents, 2000);
  assert.equal(view.itemCount, 10);
  assert.equal(view.hasProblems, true);
  assert.deepEqual(view.checkoutLines, [{ productId: P1, qty: 2 }]);
  assert.equal(view.lines[3].product, null);
  assert.equal(view.lines[4].product, null);
  assert.ok(!('is_active' in view.lines[0].product!), 'is_active is not sent to the browser');
});

test('merge: adds new lines, keeps the LARGER qty for existing ones, reports problems', async () => {
  const { deps, repo } = setup();
  repo.cart.set(P1, 4);
  const r = await mergeGuestCartCore(deps, [
    { productId: P1, qty: 2 }, // existing 4 stays 4
    { productId: P2, qty: 9 }, // stock 3 → capped
    { productId: P3, qty: 1 }, // out of stock
    { productId: HIDDEN, qty: 1 }, // unavailable
  ]);
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(repo.cart.get(P1), 4);
  assert.equal(repo.cart.get(P2), 3);
  assert.deepEqual(
    r.data.merged.map((m) => m.result),
    ['merged', 'capped', 'out_of_stock', 'unavailable'],
  );
  assert.equal(r.data.dropped, 0);
  assert.match(r.message!, /1 item had less stock/);
  assert.match(r.message!, /1 item is out of stock/);
  assert.match(r.message!, /1 item is no longer available/);
  assert.deepEqual(r.data.cart.checkoutLines, [{ productId: P1, qty: 4 }, { productId: P2, qty: 3 }]);
});

test('merge twice (retry / double click) does not double the cart', async () => {
  const { deps, repo } = setup();
  const guest = [{ productId: P1, qty: 2 }];
  await mergeGuestCartCore(deps, guest);
  await mergeGuestCartCore(deps, guest);
  assert.equal(repo.cart.get(P1), 2);
});

test('merge: messy localStorage data — bad lines skipped, duplicates added up, not fatal', async () => {
  const { deps, repo } = setup();
  const r = await mergeGuestCartCore(deps, [
    { productId: P1, qty: 1 },
    { productId: P1, qty: 2 },
    { productId: 'abc', qty: 1 },
    { productId: P2, qty: 0 },
    null,
    'x',
    { productId: P2 },
  ]);
  assert.ok(r.ok);
  assert.equal(repo.cart.get(P1), 3);
  assert.equal(r.data.dropped, 5);
  assert.match(r.message!, /5 unreadable lines were skipped/);
  assert.ok(repo.calls.includes('merge:1'));
});

test('merge: empty guest cart → no merge call, just the cart; not an array → invalid_input', async () => {
  const { deps, repo } = setup();
  const r = await mergeGuestCartCore(deps, []);
  assert.ok(r.ok && r.message === undefined && r.data.merged.length === 0);
  assert.ok(!repo.calls.some((c) => c.startsWith('merge')));
  const bad = await mergeGuestCartCore(deps, { productId: P1 });
  assert.ok(!bad.ok && bad.code === 'invalid_input');
});

test('merge: more than 50 guest lines → only 50 sent', async () => {
  const { deps, repo } = setup();
  const many = Array.from({ length: 60 }, (_, i) => ({ productId: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, qty: 1 }));
  const r = await mergeGuestCartCore(deps, many);
  assert.ok(r.ok);
  assert.ok(repo.calls.includes('merge:50'));
  assert.equal(r.data.dropped, 10);
});

test('mergeMessage: nothing to say when all went in cleanly', () => {
  assert.equal(mergeMessage([{ productId: P1, qty: 1, result: 'added' }, { productId: P2, qty: 1, result: 'merged' }], 0), undefined);
  assert.equal(mergeMessage([{ productId: P1, qty: 0, result: 'cart_full' }], 1), 'Cart saved. 1 item did not fit (50 items max); 1 unreadable line was skipped.');
});

test('database error → server_error, logged; unexpected error → generic message, logged', async () => {
  const { deps, repo, logs } = setup();
  repo.failWith = new CartError('server_error', 'Could not update your cart. Please try again.', { code: 'XX000' });
  const r1 = await getCartCore(deps);
  assert.ok(!r1.ok && r1.code === 'server_error');
  repo.failWith = new TypeError('boom');
  const r2 = await getCartCore(deps);
  assert.ok(!r2.ok && r2.code === 'server_error' && r2.message === 'Something went wrong. Please try again.');
  assert.equal(logs.length, 2);
});
