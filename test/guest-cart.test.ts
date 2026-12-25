// Guest cart in localStorage (browser helper) + cleanCartLines.
// Run: npx tsx --test test/guest-cart.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addGuestItem,
  clearGuestCart,
  GUEST_CART_EVENT,
  GUEST_CART_KEY,
  guestCartCount,
  readGuestCart,
  removeGuestItem,
  setGuestQty,
  syncGuestCart,
} from '../src/lib/cart/guest';
import { cleanCartLines } from '../src/lib/cart/lines';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

class MemStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

test('add, add again, set, remove, count; stored as JSON under one key', () => {
  const s = new MemStorage();
  addGuestItem(P1, 1, s);
  addGuestItem(P1.toUpperCase(), 2, s);
  addGuestItem(P2, 1, s);
  assert.deepEqual(readGuestCart(s), [{ productId: P1, qty: 3 }, { productId: P2, qty: 1 }]);
  assert.equal(guestCartCount(s), 4);
  setGuestQty(P2, 5, s);
  assert.equal(readGuestCart(s)[1].qty, 5);
  removeGuestItem(P1, s);
  assert.deepEqual(JSON.parse(s.getItem(GUEST_CART_KEY)!), [{ productId: P2, qty: 5 }]);
  setGuestQty(P2, 0, s);
  assert.equal(s.getItem(GUEST_CART_KEY), null, 'empty cart removes the key');
});

test('limits: max 99 per product, max 50 products, bad input ignored', () => {
  const s = new MemStorage();
  addGuestItem(P1, 98, s);
  addGuestItem(P1, 5, s);
  assert.equal(readGuestCart(s)[0].qty, 99);
  setGuestQty(P1, 500, s);
  assert.equal(readGuestCart(s)[0].qty, 99);
  addGuestItem('nope', 1, s);
  addGuestItem(P2, 0, s);
  addGuestItem(P2, 1.5, s);
  setGuestQty(P1, -1, s);
  assert.deepEqual(readGuestCart(s), [{ productId: P1, qty: 99 }]);
  for (let i = 0; i < 60; i++) addGuestItem(`00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, 1, s);
  assert.equal(readGuestCart(s).length, 50);
});

test('broken or tampered storage → treated as empty / cleaned, never throws', () => {
  const s = new MemStorage();
  s.setItem(GUEST_CART_KEY, '{not json');
  assert.deepEqual(readGuestCart(s), []);
  s.setItem(GUEST_CART_KEY, JSON.stringify({ productId: P1 }));
  assert.deepEqual(readGuestCart(s), []);
  s.setItem(GUEST_CART_KEY, JSON.stringify([{ productId: P1, qty: 2, price: 1 }, { productId: '<script>', qty: 1 }]));
  assert.deepEqual(readGuestCart(s), [{ productId: P1, qty: 2 }], 'only id + qty kept (no prices)');
});

test('blocked localStorage (null / throwing) → no crash', () => {
  assert.deepEqual(readGuestCart(null), []);
  assert.deepEqual(addGuestItem(P1, 1, null), []);
  const throwing = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceeded');
    },
    removeItem() {
      throw new Error('x');
    },
  };
  assert.deepEqual(readGuestCart(throwing), []);
  assert.doesNotThrow(() => addGuestItem(P1, 1, throwing));
  assert.doesNotThrow(() => clearGuestCart(throwing));
});

test('change event fires for the header badge (in a browser)', () => {
  const fired: string[] = [];
  const g = globalThis as unknown as { window?: unknown };
  g.window = { dispatchEvent: (e: Event) => fired.push(e.type), localStorage: new MemStorage() };
  try {
    addGuestItem(P1, 1);
    assert.equal(guestCartCount(), 1, 'uses window.localStorage by default');
    clearGuestCart();
    assert.deepEqual(fired, [GUEST_CART_EVENT, GUEST_CART_EVENT]);
  } finally {
    delete g.window;
  }
});

test('syncGuestCart: clears localStorage ONLY when the server saved it', async () => {
  const s = new MemStorage();
  assert.equal(await syncGuestCart(async () => ({ ok: true }), s), null, 'nothing to send');

  addGuestItem(P1, 2, s);
  const sent: unknown[] = [];
  const fail = await syncGuestCart(async (lines) => (sent.push(lines), { ok: false, message: 'Please log in again.' }), s);
  assert.equal(fail?.ok, false);
  assert.equal(readGuestCart(s).length, 1, 'kept for another try');

  const thrown = await syncGuestCart(async (): Promise<{ ok: boolean }> => {
    throw new Error('network');
  }, s);
  assert.equal(thrown?.ok, false);
  assert.equal(readGuestCart(s).length, 1);

  const ok = await syncGuestCart(async (lines) => (sent.push(lines), { ok: true, message: 'Cart saved.' }), s);
  assert.equal(ok?.message, 'Cart saved.');
  assert.deepEqual(readGuestCart(s), []);
  assert.deepEqual(sent, [[{ productId: P1, qty: 2 }], [{ productId: P1, qty: 2 }]]);
});

test('cleanCartLines: not an array, nulls, floats, huge qty, duplicates', () => {
  assert.deepEqual(cleanCartLines(undefined), { lines: [], dropped: 0 });
  assert.deepEqual(cleanCartLines('x'), { lines: [], dropped: 1 });
  const r = cleanCartLines([{ productId: P1, qty: 2.9 }, { productId: P1, qty: 150 }, null, { productId: P2, qty: Infinity }]);
  assert.deepEqual(r.lines, [{ productId: P1, qty: 99 }]);
  assert.equal(r.dropped, 2);
});
