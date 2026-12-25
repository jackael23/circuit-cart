// Demo mode catalog (src/lib/shop/demo.ts): same rules as the Supabase queries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as demo from '../src/lib/shop/demo';

test('lists 40 active products, 12 per page, 4 pages', () => {
  const r = demo.demoListProducts({});
  assert.equal(r.total, 40);
  assert.equal(r.items.length, 12);
  assert.equal(r.pageCount, 4);
  assert.equal(demo.demoListProducts({ page: 4 }).items.length, 4);
  assert.equal(demo.demoListProducts({ page: 9 }).items.length, 0);
});

test('prefix search: "alon bu" finds Alon Buds, "usb-c" stays whole', () => {
  assert.deepEqual(demo.demoListProducts({ q: 'alon bu', sort: 'name' }).items.map((p) => p.name), ['Alon Buds Lite', 'Alon Buds Pro ANC']);
  assert.equal(demo.demoListProducts({ q: 'usb-c' }).total, 5);
  assert.equal(demo.demoListProducts({ q: 'zzzz' }).total, 0);
});

test('filters: category, brand, price in pesos, in stock', () => {
  const r = demo.demoListProducts({ category: 'audio', brands: ['Alon Audio'], maxPrice: 2000 });
  assert.equal(r.total, 3);
  assert.ok(r.items.every((p) => p.category.slug === 'audio' && p.price_cents <= 200000));
  assert.ok(demo.demoListProducts({ inStockOnly: true, pageSize: 48 }).items.every((p) => p.stock > 0));
  assert.equal(demo.demoListProducts({ inStockOnly: true }).total, 39); // Tala Watch Kids has 0
});

test('sort by price both ways', () => {
  const asc = demo.demoListProducts({ sort: 'price-asc', pageSize: 48 }).items.map((p) => p.price_cents);
  assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
  assert.equal(demo.demoListProducts({ sort: 'price-desc' }).items[0].name, 'Kidlat Power Station 300');
});

test('product by slug, related, brands, price range, ids', () => {
  const p = demo.demoProductBySlug('alon-buds-pro-anc');
  assert.ok(p);
  assert.equal(p.category.slug, 'audio');
  assert.equal(demo.demoProductBySlug('nope'), null);
  const rel = demo.demoRelated(p, 4);
  assert.equal(rel.length, 4);
  assert.ok(rel.every((r) => r.category_id === p.category_id && r.id !== p.id));
  assert.deepEqual(demo.demoBrands('audio'), ['Alon Audio']);
  assert.deepEqual(demo.demoPriceRange(), { minCents: 24900, maxCents: 1299900 });
  assert.equal(demo.demoProductsByIds([p.id, 'missing']).length, 1);
  assert.equal(demo.demoFeatured(8).length, 8);
});
