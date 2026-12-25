// Checks the HTTP requests the Supabase admin repo + auth send (fetch is faked, no server).
// Run: npx tsx --test test/admin-repo.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/db';
import { supabaseAdminRepo } from '../src/lib/admin/repo';
import { supabaseAdminAuth } from '../src/lib/admin/auth';
import { AdminError } from '../src/lib/admin/types';

const URL_BASE = 'http://supabase.test';
const P1 = '11111111-1111-4111-8111-111111111111';
type Call = { url: URL; method: string; headers: Headers; body?: unknown; raw?: unknown };
const calls: Call[] = [];
let reply: (c: Call) => { status: number; body?: unknown; headers?: Record<string, string> } = () => ({ status: 200, body: [] });

const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  let body: unknown;
  if (typeof init?.body === 'string') {
    try {
      body = JSON.parse(init.body);
    } catch {
      body = init.body;
    }
  }
  const call: Call = { url: new URL(req.url), method: req.method, headers: req.headers, body, raw: init?.body };
  calls.push(call);
  const r = reply(call);
  return new Response(r.status === 204 || r.body === undefined ? null : JSON.stringify(r.body), {
    status: r.status,
    headers: { 'content-type': 'application/json', ...(r.headers ?? {}) },
  });
};

// The admin's OWN session (publishable key + user token), never the secret key.
const db = createClient<Database>(URL_BASE, 'publishable-placeholder', {
  global: { fetch: fakeFetch, headers: { Authorization: 'Bearer user-access-token' } },
  auth: { persistSession: false, autoRefreshToken: false },
});
const repo = supabaseAdminRepo(db, URL_BASE);
const last = () => calls[calls.length - 1];
const row = { id: P1, slug: 's', name: 'N', brand: 'B', description: '', specs: { Battery: 8 }, price_cents: 100, compare_at_cents: null, stock: 1, category_id: 1, images: [], is_active: true, is_featured: false, created_at: 't', updated_at: 't' };

test('requests use the signed-in user token, not a secret key', async () => {
  reply = () => ({ status: 200, body: row });
  await repo.getProduct(P1);
  assert.equal(last().headers.get('apikey'), 'publishable-placeholder');
  assert.equal(last().headers.get('authorization'), 'Bearer user-access-token');
});

test('insertProduct: POST /products, returns row with specs as strings; 23505 → slug_taken', async () => {
  reply = () => ({ status: 201, body: row });
  const p = await repo.insertProduct({ name: 'N', slug: 's', brand: 'B', description: '', specs: {}, price_cents: 100, compare_at_cents: null, stock: 1, category_id: 1, is_active: true, is_featured: false });
  assert.equal(last().method, 'POST');
  assert.equal(last().url.pathname, '/rest/v1/products');
  assert.deepEqual(p.specs, { Battery: '8' });

  reply = () => ({ status: 409, body: { code: '23505', message: 'duplicate key value violates unique constraint "products_slug_key"', details: null, hint: null } });
  await assert.rejects(repo.insertProduct({ ...p, specs: {} }), (e: AdminError) => e.code === 'slug_taken' && !!e.fieldErrors?.slug);
  reply = () => ({ status: 409, body: { code: '23503', message: 'violates foreign key constraint', details: null, hint: null } });
  await assert.rejects(repo.insertProduct({ ...p, specs: {} }), (e: AdminError) => e.code === 'invalid_input' && !!e.fieldErrors?.categoryId);
  reply = () => ({ status: 403, body: { code: '42501', message: 'new row violates row-level security policy for table "products"', details: null, hint: null } });
  await assert.rejects(repo.insertProduct({ ...p, specs: {} }), (e: AdminError) => e.code === 'forbidden');
});

test('updateProduct filters by updated_at when given; empty result → null', async () => {
  reply = () => ({ status: 200, body: [] });
  const r = await repo.updateProduct(P1, { stock: 3 }, '2026-12-11T01:02:03.123+00:00');
  assert.equal(r, null);
  assert.equal(last().method, 'PATCH');
  assert.equal(last().url.searchParams.get('id'), `eq.${P1}`);
  assert.equal(last().url.searchParams.get('updated_at'), 'eq.2026-12-11T01:02:03.123+00:00');
  assert.deepEqual(last().body, { stock: 3 });
});

test('productHasOrders counts order_items with a HEAD request', async () => {
  reply = () => ({ status: 200, headers: { 'content-range': '*/2' } });
  assert.equal(await repo.productHasOrders(P1), true);
  assert.equal(last().method, 'HEAD');
  assert.equal(last().url.pathname, '/rest/v1/order_items');
  assert.equal(last().url.searchParams.get('product_id'), `eq.${P1}`);
  reply = () => ({ status: 200, headers: { 'content-range': '*/0' } });
  assert.equal(await repo.productHasOrders(P1), false);
});

test('uploadImage → POST /storage/v1/object/product-images/<path>, no overwrite', async () => {
  reply = () => ({ status: 200, body: { Key: 'product-images/x', Id: '1' } });
  await repo.uploadImage(`${P1}/a.png`, new Uint8Array([1, 2, 3]), 'image/png');
  assert.equal(last().method, 'POST');
  assert.equal(last().url.pathname, `/storage/v1/object/product-images/${P1}/a.png`);
  assert.equal(last().headers.get('x-upsert'), 'false');
  assert.equal(last().headers.get('authorization'), 'Bearer user-access-token');

  reply = () => ({ status: 403, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } });
  await assert.rejects(repo.uploadImage(`${P1}/b.png`, new Uint8Array([1]), 'image/png'), (e: AdminError) => e.code === 'forbidden');
});

test('removeImages → DELETE with the paths; publicImageUrl format', async () => {
  reply = () => ({ status: 200, body: [] });
  await repo.removeImages([`${P1}/a.png`]);
  assert.equal(last().method, 'DELETE');
  assert.equal(last().url.pathname, '/storage/v1/object/product-images');
  assert.deepEqual(last().body, { prefixes: [`${P1}/a.png`] });
  const n = calls.length;
  await repo.removeImages([]);
  assert.equal(calls.length, n, 'nothing to delete → no request');
  assert.equal(repo.publicImageUrl(`${P1}/a.png`), `${URL_BASE}/storage/v1/object/public/product-images/${P1}/a.png`);
});

test('setOrderStatus: PATCH status only, filtered by current status; P0003 → invalid_status', async () => {
  reply = () => ({ status: 200, body: [{ id: 'o1' }] });
  assert.equal(await repo.setOrderStatus('o1', 'paid', 'shipped'), 'ok');
  assert.deepEqual(last().body, { status: 'shipped' });
  assert.equal(last().url.searchParams.get('status'), 'eq.paid');
  reply = () => ({ status: 200, body: [] });
  assert.equal(await repo.setOrderStatus('o1', 'paid', 'shipped'), 'conflict');
  reply = () => ({ status: 400, body: { code: 'P0003', message: 'cannot change order from paid to delivered', details: null, hint: null } });
  await assert.rejects(repo.setOrderStatus('o1', 'paid', 'delivered'), (e: AdminError) => e.code === 'invalid_status');
});

test('dashboard reads: sales_by_day + admin_order_counts RPCs, low stock query', async () => {
  reply = (c) => {
    if (c.url.pathname.endsWith('/sales_by_day')) return { status: 200, body: [{ day: '2026-12-11', orders: '2', revenue_cents: '300000' }] };
    if (c.url.pathname.endsWith('/admin_order_counts')) return { status: 200, body: [{ status: 'paid', orders: '3', stock_issues: '1' }] };
    return { status: 200, body: [{ id: P1, name: 'N', slug: 's', stock: 0, is_active: true }] };
  };
  assert.deepEqual(await repo.salesByDay(7), [{ day: '2026-12-11', orders: 2, revenueCents: 300000 }]);
  assert.deepEqual(last().body, { p_days: 7 });
  assert.deepEqual(await repo.orderCounts(), [{ status: 'paid', orders: 3, stockIssues: 1 }]);
  const low = await repo.lowStock(5, 20);
  assert.equal(low.length, 1);
  assert.equal(last().url.searchParams.get('stock'), 'lte.5');
  assert.equal(last().url.searchParams.get('limit'), '20');
});

test('supabaseAdminAuth: no session → no user; role read from profiles; errors → null', async () => {
  const auth = supabaseAdminAuth(db);
  reply = () => ({ status: 401, body: { code: 401, msg: 'invalid JWT' } });
  assert.equal(await auth.currentUser(), null, 'bad / missing login → null (→ login_required)');
  reply = () => ({ status: 200, body: [{ unexpected: true }] });
  assert.equal(await auth.currentUser(), null, 'odd reply without a user id → null');

  reply = (c) => {
    if (c.url.pathname === '/auth/v1/user') return { status: 200, body: { id: 'u-1', email: 'a@test.local', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: 't' } };
    return { status: 200, body: { role: 'admin' } };
  };
  // with a token, getUser() asks Supabase Auth (/auth/v1/user) to verify it
  const { data } = await db.auth.getUser('user-access-token');
  assert.equal(data.user?.id, 'u-1');
  assert.equal(last().url.pathname, '/auth/v1/user');
  assert.equal(await auth.roleOf('u-1'), 'admin');
  assert.equal(last().url.pathname, '/rest/v1/profiles');
  assert.equal(last().url.searchParams.get('id'), 'eq.u-1');

  reply = () => ({ status: 200, body: { role: 'superuser' } });
  assert.equal(await auth.roleOf('u-1'), null, 'unknown role → null');
  reply = () => ({ status: 500, body: { message: 'boom' } });
  assert.equal(await auth.roleOf('u-1'), null, 'error → null (treated as not admin)');
});
