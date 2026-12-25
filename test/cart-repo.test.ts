// Checks the HTTP requests the Supabase cart repo sends (fetch is faked, no server).
// Run: npx tsx --test test/cart-repo.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/db';
import { cartErrorFromDb, supabaseCartRepo } from '../src/lib/cart/repo';
import { CartError } from '../src/lib/cart/types';

const URL_BASE = 'http://supabase.test';
const P1 = '11111111-1111-4111-8111-111111111111';
type Call = { url: URL; method: string; headers: Headers; body?: unknown };
const calls: Call[] = [];
let reply: (c: Call) => { status: number; body?: unknown } = () => ({ status: 200, body: [] });

const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  const call: Call = {
    url: new URL(req.url),
    method: req.method,
    headers: req.headers,
    body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
  };
  calls.push(call);
  const r = reply(call);
  return new Response(r.status === 204 || r.body === undefined ? null : JSON.stringify(r.body), {
    status: r.status,
    headers: { 'content-type': 'application/json' },
  });
};

const db = createClient<Database>(URL_BASE, 'publishable-placeholder', {
  global: { fetch: fakeFetch, headers: { Authorization: 'Bearer user-access-token' } },
  auth: { persistSession: false, autoRefreshToken: false },
});
const repo = supabaseCartRepo(db);
const last = () => calls[calls.length - 1];

test('listLines: GET cart_items of this user with the product embedded, oldest first; user token', async () => {
  reply = () => ({
    status: 200,
    body: [
      { product_id: P1, qty: 2, added_at: 't', product: { id: P1, slug: 's', name: 'N', brand: 'B', price_cents: 100, compare_at_cents: null, stock: 5, images: [], is_active: true } },
      { product_id: 'gone', qty: 1, added_at: 't', product: null },
    ],
  });
  const lines = await repo.listLines('user-1');
  assert.equal(last().method, 'GET');
  assert.equal(last().url.pathname, '/rest/v1/cart_items');
  assert.equal(last().url.searchParams.get('user_id'), 'eq.user-1');
  assert.match(last().url.searchParams.get('select')!, /product:products\(.*is_active\)/);
  assert.equal(last().url.searchParams.get('order'), 'added_at.asc,product_id.asc');
  assert.equal(last().headers.get('apikey'), 'publishable-placeholder');
  assert.equal(last().headers.get('authorization'), 'Bearer user-access-token');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].product?.stock, 5);
  assert.equal(lines[1].product, null);
});

test('addItem / setQty call the SQL functions; numbers come back', async () => {
  reply = () => ({ status: 200, body: 3 });
  assert.equal(await repo.addItem(P1, 2), 3);
  assert.equal(last().method, 'POST');
  assert.equal(last().url.pathname, '/rest/v1/rpc/cart_add_item');
  assert.deepEqual(last().body, { p_product_id: P1, p_qty: 2 });
  reply = () => ({ status: 200, body: 0 });
  assert.equal(await repo.setQty(P1, 0), 0);
  assert.equal(last().url.pathname, '/rest/v1/rpc/cart_set_qty');
  assert.deepEqual(last().body, { p_product_id: P1, p_qty: 0 });
});

test('removeItem / clear: DELETE filtered by user (and product)', async () => {
  reply = () => ({ status: 204 });
  await repo.removeItem('user-1', P1);
  assert.equal(last().method, 'DELETE');
  assert.equal(last().url.searchParams.get('user_id'), 'eq.user-1');
  assert.equal(last().url.searchParams.get('product_id'), `eq.${P1}`);
  await repo.clear('user-1');
  assert.equal(last().method, 'DELETE');
  assert.equal(last().url.searchParams.get('user_id'), 'eq.user-1');
  assert.equal(last().url.searchParams.get('product_id'), null);
});

test('mergeGuest: sends snake_case items, maps the result rows', async () => {
  reply = () => ({ status: 200, body: [{ product_id: P1, qty: 2, result: 'added' }] });
  const r = await repo.mergeGuest([{ productId: P1, qty: 2 }]);
  assert.equal(last().url.pathname, '/rest/v1/rpc/cart_merge_guest');
  assert.deepEqual(last().body, { p_items: [{ product_id: P1, qty: 2 }] });
  assert.deepEqual(r, [{ productId: P1, qty: 2, result: 'added' }]);
});

test('database error codes → friendly CartErrors', async () => {
  const cases: [string, string][] = [
    ['P0001', 'unavailable'],
    ['P0002', 'out_of_stock'],
    ['P0004', 'cart_full'],
    ['P0005', 'not_found'],
    ['22023', 'invalid_input'],
    ['42501', 'login_required'],
    ['PGRST202', 'server_error'], // function missing (migration not applied)
  ];
  for (const [code, want] of cases) {
    reply = () => ({ status: 400, body: { code, message: 'x', details: null, hint: null } });
    await assert.rejects(repo.addItem(P1, 1), (e: CartError) => e instanceof CartError && e.code === want, code);
  }
  assert.equal(cartErrorFromDb({}).code, 'server_error');
});
