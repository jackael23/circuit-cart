// Checks the HTTP requests that queries.ts sends (no server needed: fetch is faked).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/db';
import * as q from '../src/lib/queries';
import { formatPeso, discountPercent } from '../src/lib/money';

const calls: { url: URL; method: string; headers: Headers; body?: string }[] = [];
let reply: { status: number; body: unknown; range?: string } = { status: 200, body: [] };
const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  calls.push({ url: new URL(req.url), method: req.method, headers: req.headers, body: init?.body as string | undefined });
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (reply.range) h['content-range'] = reply.range;
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers: h });
};
const db = createClient<Database>('http://localhost:54321', 'anon-key', { global: { fetch: fakeFetch }, auth: { persistSession: false } });
const last = () => calls[calls.length - 1];

test('listProducts builds search, filters, sort and range', async () => {
  reply = { status: 200, body: [{ id: 'x', specs: { Battery: '8 h', n: 5, bad: null } }], range: '0-0/25' };
  const res = await q.listProducts(db, { q: 'wireless earbuds', category: 'audio', brands: ['Alon Audio'], minPrice: 500, maxPrice: 2500.5, inStockOnly: true, sort: 'price-asc', page: 2, pageSize: 12 });
  const p = last().url.searchParams;
  assert.equal(last().url.pathname, '/rest/v1/products');
  assert.equal(p.get('is_active'), 'eq.true');
  assert.equal(p.get('search'), 'fts(simple).wireless:* & earbuds:*');
  assert.equal(p.get('category.slug'), 'eq.audio');
  assert.equal(p.get('brand'), 'in.(Alon Audio)');
  assert.deepEqual(p.getAll('price_cents'), ['gte.50000', 'lte.250050']);
  assert.equal(p.get('stock'), 'gt.0');
  assert.equal(p.get('order'), 'price_cents.asc,id.asc');
  assert.equal(p.get('offset'), '12');
  assert.equal(p.get('limit'), '12');
  assert.match(p.get('select')!, /category:categories!inner\(name,slug\)/);
  assert.ok(!p.get('select')!.includes('search'), 'never selects the tsvector column');
  assert.match(last().headers.get('prefer') ?? '', /count=exact/);
  assert.equal(res.total, 25);
  assert.equal(res.pageCount, 3);
  assert.deepEqual(res.items[0].specs, { Battery: '8 h', n: '5' });
});

test('listProducts clamps bad paging and defaults to newest', async () => {
  reply = { status: 200, body: [], range: '*/0' };
  await q.listProducts(db, { page: -3, pageSize: 1000 });
  const p = last().url.searchParams;
  assert.equal(p.get('offset'), '0'); // page 1
  assert.equal(p.get('limit'), '48');
  assert.equal(p.get('order'), 'created_at.desc,id.asc');
});

test('page past the end returns empty instead of throwing', async () => {
  reply = { status: 416, body: { code: 'PGRST103', message: 'Requested range not satisfiable' }, range: '*/25' };
  const res = await q.listProducts(db, { page: 99 });
  assert.equal(res.items.length, 0);
});

test('errors become QueryError', async () => {
  reply = { status: 500, body: { code: 'XX000', message: 'boom' } };
  await assert.rejects(q.listCategories(db), q.QueryError);
});

test('getProductBySlug rejects odd slugs without a request', async () => {
  const before = calls.length;
  assert.equal(await q.getProductBySlug(db, "x' or 1=1"), null);
  assert.equal(calls.length, before);
});

test('getOrder rejects non-uuid ids without a request', async () => {
  const before = calls.length;
  assert.equal(await q.getOrder(db, 'abc'), null);
  assert.equal(calls.length, before);
});

test('filtersFromSearchParams drops bad values', () => {
  const f = q.filtersFromSearchParams({ q: '  earbuds ', category: 'AUDIO;drop', brand: 'Alon Audio, Kidlat Power,', min: '-5', max: '2000', sort: 'evil', instock: '1', page: '2' });
  assert.deepEqual(f, { q: 'earbuds', category: undefined, brands: ['Alon Audio', 'Kidlat Power'], minPrice: undefined, maxPrice: 2000, inStockOnly: true, sort: undefined, page: 2 });
});

test('updateOrderStatus only allows valid steps and guards on old status', async () => {
  await assert.rejects(q.updateOrderStatus(db, 'id', 'delivered', 'paid'), /Cannot change/);
  reply = { status: 200, body: [{ id: 'id' }] };
  await q.updateOrderStatus(db, 'id', 'paid', 'shipped');
  assert.equal(last().method, 'PATCH');
  assert.equal(last().url.searchParams.get('status'), 'eq.paid');
  assert.deepEqual(JSON.parse(last().body!), { status: 'shipped' });
  reply = { status: 200, body: [] };
  await assert.rejects(q.updateOrderStatus(db, 'id', 'paid', 'shipped'), /changed by someone else/);
});

test('money helpers', () => {
  assert.equal(formatPeso(129900), '₱1,299.00');
  assert.equal(discountPercent(249900, 299900), 17);
  assert.equal(discountPercent(100, null), null);
});
