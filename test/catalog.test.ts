// M2 catalog: unit tests. Checks the HTTP requests sent to Supabase (fetch is faked, no server)
// and the pure helpers used by the catalog pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database, ProductFilters } from '../src/types/db';
import * as q from '../src/lib/queries';
import { catalogHref, loadCatalogPage, loadProductPage, pageNumbers, resultRange, toggleBrand } from '../src/lib/catalog';

type Call = { url: URL; method: string; headers: Headers };
const calls: Call[] = [];
// reply by table name, so parallel requests each get the right answer
let replies: Record<string, (u: URL) => { status: number; body: unknown; range?: string }> = {};
const fakeFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  calls.push({ url, method: req.method, headers: req.headers });
  const table = url.pathname.split('/').pop()!;
  const r = replies[table]?.(url) ?? { status: 200, body: [] };
  const h: Record<string, string> = { 'content-type': 'application/json' };
  if (r.range) h['content-range'] = r.range;
  return new Response(JSON.stringify(r.body), { status: r.status, headers: h });
};
const db = createClient<Database>('http://localhost:54321', 'anon-key', {
  global: { fetch: fakeFetch },
  auth: { persistSession: false },
});
const reset = () => {
  calls.length = 0;
  replies = {};
};

// --- search ----------------------------------------------------------------

test('toPrefixQuery: prefix per word, AND between words', () => {
  assert.equal(q.toPrefixQuery('wireless earb'), 'wireless:* & earb:*');
  assert.equal(q.toPrefixQuery('  Alon   BUDS '), 'alon:* & buds:*');
  assert.equal(q.toPrefixQuery('USB-C hub'), 'usb-c:* & hub:*');
  assert.equal(q.toPrefixQuery('3-in-1'), '3-in-1:*');
});

test('toPrefixQuery: operators, quotes and junk cannot reach Postgres', () => {
  assert.equal(q.toPrefixQuery(`a & b | !c <-> d:* 'e' "f" (g) \\h`), 'a:* & b:* & c:* & d:* & e:* & f:* & g:* & h:*');
  assert.equal(q.toPrefixQuery('--usb--c--'), 'usb-c:*');
  assert.equal(q.toPrefixQuery('&|!():*<>\'"'), null);
  assert.equal(q.toPrefixQuery('   '), null);
  assert.equal(q.toPrefixQuery('-'), null);
});

test('toPrefixQuery: keeps Filipino/Unicode letters, limits size', () => {
  assert.equal(q.toPrefixQuery('Señor Ñiño'), 'señor:* & ñiño:*');
  const many = q.toPrefixQuery('a b c d e f g h i j k')!;
  assert.equal(many.split(' & ').length, 8);
  assert.equal(q.toPrefixQuery('x'.repeat(100)), `${'x'.repeat(40)}:*`);
});

test('listProducts: junk-only search sends no search filter', async () => {
  reset();
  await q.listProducts(db, { q: '!!!' });
  assert.equal(calls[0].url.searchParams.get('search'), null);
});

// --- filters from the URL ------------------------------------------------------

test('filtersFromSearchParams swaps min and max when typed the wrong way round', () => {
  const f = q.filtersFromSearchParams({ min: '5000', max: '1000' });
  assert.equal(f.minPrice, 1000);
  assert.equal(f.maxPrice, 5000);
});

// --- product page ----------------------------------------------------------------

test('getProductBySlug asks for active products only', async () => {
  reset();
  replies.products = () => ({ status: 200, body: null });
  assert.equal(await q.getProductBySlug(db, 'tala-ring'), null);
  const p = calls[0].url.searchParams;
  assert.equal(p.get('slug'), 'eq.tala-ring');
  assert.equal(p.get('is_active'), 'eq.true');
});

test('getProductBySlug rejects very long slugs without a request', async () => {
  reset();
  assert.equal(await q.getProductBySlug(db, 'a'.repeat(121)), null);
  assert.equal(calls.length, 0);
});

test('loadProductPage: product + related; null without a related request when missing', async () => {
  reset();
  replies.products = (u) =>
    u.searchParams.get('slug')
      ? { status: 200, body: { id: 'p1', category_id: 'c1', specs: { Battery: '8 h' }, category: { name: 'Audio', slug: 'audio' } } }
      : { status: 200, body: [{ id: 'p2', specs: null }] };
  const page = await loadProductPage(db, 'alon-buds-pro-anc');
  assert.equal(page?.product.id, 'p1');
  assert.deepEqual(page?.product.specs, { Battery: '8 h' });
  assert.equal(page?.related[0].id, 'p2');
  const rel = calls[1].url.searchParams;
  assert.equal(rel.get('category_id'), 'eq.c1');
  assert.equal(rel.get('id'), 'neq.p1');
  assert.equal(rel.get('limit'), '4');

  reset();
  replies.products = () => ({ status: 200, body: null });
  assert.equal(await loadProductPage(db, 'nope'), null);
  assert.equal(calls.length, 1);
});

// --- price range ---------------------------------------------------------------

test('getPriceRange: cheapest and dearest, in a category', async () => {
  reset();
  replies.products = (u) => ({
    status: 200,
    body: { price_cents: u.searchParams.get('order') === 'price_cents.asc' ? 24900 : 1299900 },
  });
  assert.deepEqual(await q.getPriceRange(db, 'audio'), { minCents: 24900, maxCents: 1299900 });
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.equal(c.url.searchParams.get('category.slug'), 'eq.audio');
    assert.equal(c.url.searchParams.get('is_active'), 'eq.true');
    assert.equal(c.url.searchParams.get('limit'), '1');
  }
});

test('getPriceRange: null when empty, QueryError on failure', async () => {
  reset();
  replies.products = () => ({ status: 200, body: null });
  assert.equal(await q.getPriceRange(db), null);
  reset();
  replies.products = () => ({ status: 500, body: { message: 'boom' } });
  await assert.rejects(q.getPriceRange(db), q.QueryError);
});

// --- whole catalog page --------------------------------------------------------

const CATS = [
  { id: 'c1', name: 'Audio', slug: 'audio', sort_order: 1 },
  { id: 'c2', name: 'Wearables', slug: 'wearables', sort_order: 2 },
];

test('loadCatalogPage: runs everything with the same filters', async () => {
  reset();
  replies.categories = () => ({ status: 200, body: CATS });
  replies.products = (u) => {
    const sel = u.searchParams.get('select') ?? '';
    if (sel.startsWith('brand')) return { status: 200, body: [{ brand: 'Alon Audio' }, { brand: 'Alon Audio' }] };
    if (sel.startsWith('price_cents')) return { status: 200, body: { price_cents: 79900 } };
    return { status: 200, body: [{ id: 'p1', specs: {} }], range: '0-0/13' };
  };
  const page = await loadCatalogPage(db, { q: 'buds', category: 'audio', sort: 'price-asc', page: '2' });
  assert.equal(page.result.total, 13);
  assert.equal(page.result.page, 2);
  assert.deepEqual(page.brands, ['Alon Audio']);
  assert.deepEqual(page.priceRange, { minCents: 79900, maxCents: 79900 });
  assert.equal(page.activeCategory?.name, 'Audio');
  assert.equal(page.unknownCategory, false);
  const productCalls = calls.filter((c) => c.url.pathname.endsWith('/products'));
  assert.equal(productCalls.length, 4); // list + brands + 2 price edges
  for (const c of productCalls) assert.equal(c.url.searchParams.get('category.slug'), 'eq.audio');
});

test('loadCatalogPage: unknown category is flagged (404), no category is fine', async () => {
  reset();
  replies.categories = () => ({ status: 200, body: CATS });
  replies.products = (u) =>
    (u.searchParams.get('select') ?? '').startsWith('price_cents')
      ? { status: 200, body: null } // maybeSingle: no row
      : { status: 200, body: [], range: '*/0' };
  const bad = await loadCatalogPage(db, { category: 'toasters' });
  assert.equal(bad.unknownCategory, true);
  assert.equal(bad.activeCategory, null);
  const all = await loadCatalogPage(db, {});
  assert.equal(all.unknownCategory, false);
  assert.equal(all.activeCategory, null);
});

// --- links and pagination --------------------------------------------------------

const F: ProductFilters = { q: 'buds', category: 'audio', brands: ['Alon Audio'], minPrice: 500, maxPrice: 3000, inStockOnly: true, sort: 'price-asc', page: 3 };

test('catalogHref: change goes back to page 1, page change keeps filters', () => {
  assert.equal(catalogHref(F, { sort: 'name' }), '/products?q=buds&category=audio&brand=Alon+Audio&min=500&max=3000&instock=1&sort=name');
  assert.equal(catalogHref(F, { page: 4 }), '/products?q=buds&category=audio&brand=Alon+Audio&min=500&max=3000&instock=1&sort=price-asc&page=4');
  assert.equal(catalogHref(F, { category: undefined, brands: undefined }), '/products?q=buds&min=500&max=3000&instock=1&sort=price-asc');
  assert.equal(catalogHref({}, {}), '/products');
  assert.equal(catalogHref({ sort: 'newest', page: 1 }, { page: 1 }), '/products');
  assert.equal(catalogHref({}, { q: 'a&b=c' }, '/search'), '/search?q=a%26b%3Dc');
});

test('catalogHref round-trips through filtersFromSearchParams', () => {
  const href = catalogHref(F, { page: 3 });
  const sp = Object.fromEntries(new URL(href, 'http://x').searchParams);
  const back = q.filtersFromSearchParams(sp);
  assert.deepEqual(back, F);
});

test('toggleBrand adds and removes', () => {
  assert.deepEqual(toggleBrand({}, 'Habi Gear'), ['Habi Gear']);
  assert.deepEqual(toggleBrand({ brands: ['Habi Gear'] }, 'Diwa Tech'), ['Diwa Tech', 'Habi Gear']);
  assert.equal(toggleBrand({ brands: ['Habi Gear'] }, 'Habi Gear'), undefined);
});

test('pageNumbers', () => {
  assert.deepEqual(pageNumbers(5, 10), [1, '…', 4, 5, 6, '…', 10]);
  assert.deepEqual(pageNumbers(1, 10), [1, 2, '…', 10]);
  assert.deepEqual(pageNumbers(3, 10), [1, 2, 3, 4, '…', 10]);
  assert.deepEqual(pageNumbers(10, 10), [1, '…', 9, 10]);
  assert.deepEqual(pageNumbers(8, 10), [1, '…', 7, 8, 9, 10]);
  assert.deepEqual(pageNumbers(2, 4), [1, 2, 3, 4]);
  assert.deepEqual(pageNumbers(99, 3), [1, 2, 3]);
  assert.deepEqual(pageNumbers(1, 1), [1]);
  assert.deepEqual(pageNumbers(1, 0), []);
});

test('resultRange', () => {
  assert.deepEqual(resultRange({ page: 2, pageSize: 12, total: 39, items: new Array(12) }), { from: 13, to: 24, total: 39 });
  assert.deepEqual(resultRange({ page: 4, pageSize: 12, total: 39, items: new Array(3) }), { from: 37, to: 39, total: 39 });
  assert.deepEqual(resultRange({ page: 9, pageSize: 12, total: 39, items: [] }), { from: 0, to: 0, total: 39 });
});
