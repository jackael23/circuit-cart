// M2 catalog on a REAL local Postgres 16 (all migrations + seed), as role `anon` like a visitor.
// Checks what the URL tests cannot: that the prefix search finds the right gadgets, that RLS
// hides inactive products, and that the price range / brand filters give the expected rows.
// The SQL below is what PostgREST runs for the requests checked in catalog.test.ts.
// Run with test/run_pg_catalog_test.sh (local test server only, NEVER Supabase).
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { toPrefixQuery } from '../src/lib/queries';

const CONN = process.env.PG_TEST_URL ?? 'postgres://postgres@localhost:5432/cc_test';
const su = new pg.Pool({ connectionString: CONN, max: 2 });
before(async () => {
  // like an admin hiding a product (the seed has every product active)
  await su.query(`update public.products set is_active = false where slug = 'tala-ring'`);
});
after(() => su.end());

async function anon<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  const c = await su.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('role', 'anon', true), set_config('request.jwt.claims', '{"role":"anon"}', true)`);
    const r = await c.query<T>(sql, params);
    await c.query('rollback');
    return r.rows;
  } finally {
    c.release();
  }
}

/** Names found by the shopper's search text, like listProducts({ q }). */
async function search(text: string, category?: string) {
  const tsq = toPrefixQuery(text);
  assert.ok(tsq, `"${text}" should be searchable`);
  const rows = await anon<{ name: string }>(
    `select p.name from public.products p join public.categories c on c.id = p.category_id
      where p.is_active and p.search @@ to_tsquery('simple', $1) and ($2::text is null or c.slug = $2)
      order by p.name`,
    [tsq, category ?? null],
  );
  return rows.map((r) => r.name);
}

test('half-typed words find products (prefix search)', async () => {
  assert.deepEqual(await search('alon bu'), ['Alon Buds Lite', 'Alon Buds Pro ANC']);
  const chargers = await search('charg');
  assert.ok(chargers.includes('Kidlat 20W Fast Charger'));
  assert.ok(chargers.includes('Kidlat MagPad Wireless Charger'));
});

test('brand words and mixed case work', async () => {
  const habi = await search('HABI case');
  assert.deepEqual(habi, ['Habi Clear Case', 'Habi Rugged Case']);
});

test('hyphenated words: usb-c and 3-in-1', async () => {
  const usbc = await search('usb-c');
  assert.ok(usbc.includes('Diwa USB-C Hub 7-in-1'));
  assert.ok(usbc.includes('Habi Braided USB-C Cable 2m'));
  assert.deepEqual(await search('3-in-1'), ['Kidlat 3-in-1 Charging Stand']);
  assert.deepEqual(await search('7-in'), ['Diwa USB-C Hub 7-in-1']);
});

test('search + category together', async () => {
  const audioWireless = await search('wireless', 'chargers-power');
  assert.ok(audioWireless.length > 0);
  const rows = await anon<{ slug: string }>(
    `select distinct c.slug from public.products p join public.categories c on c.id = p.category_id
      where p.search @@ to_tsquery('simple', $1) and c.slug = 'chargers-power'`,
    [toPrefixQuery('wireless')],
  );
  assert.deepEqual(rows.map((r) => r.slug), ['chargers-power']);
});

test('no match gives empty, never an error, even for odd input', async () => {
  assert.deepEqual(await search('zzzqqq'), []);
  // the nastiest things a shopper can type still make a valid tsquery or null
  for (const text of ["it's", 'a&b|c', '(x)', 'x:*y', 'ñ-ñ', '--a--', '1.5mm']) {
    const tsq = toPrefixQuery(text);
    if (tsq) await anon(`select to_tsquery('simple', $1)`, [tsq]);
  }
});

test('inactive product (Tala Ring) is hidden from visitors, even by slug or search', async () => {
  assert.deepEqual(await search('tala ring'), []);
  const bySlug = await anon(`select id from public.products where slug = 'tala-ring' and is_active`);
  assert.equal(bySlug.length, 0);
  const anyRow = await anon(`select id from public.products where slug = 'tala-ring'`);
  assert.equal(anyRow.length, 0, 'RLS hides it even without the is_active filter');
});

test('price range per category matches the seed', async () => {
  const range = async (slug: string | null) =>
    (
      await anon<{ min: number; max: number }>(
        `select min(p.price_cents)::int as min, max(p.price_cents)::int as max
           from public.products p join public.categories c on c.id = p.category_id
          where p.is_active and ($1::text is null or c.slug = $1)`,
        [slug],
      )
    )[0];
  assert.deepEqual(await range('audio'), { min: 79900, max: 429900 });
  assert.deepEqual(await range('wearables'), { min: 29900, max: 479900 }); // Tala Ring (₱5,999) is hidden
  assert.deepEqual(await range(null), { min: 24900, max: 1299900 });
});

test('brand list per category (listBrands) and in-stock filter', async () => {
  const brands = await anon<{ brand: string }>(
    `select distinct p.brand from public.products p join public.categories c on c.id = p.category_id
      where p.is_active and c.slug = 'smart-home'`,
  );
  assert.deepEqual(brands.map((b) => b.brand), ['Sinag Home']);
  const outOfStock = await anon<{ name: string }>(
    `select name from public.products where is_active and stock = 0 order by name`,
  );
  assert.deepEqual(outOfStock.map((r) => r.name), ['Tala Watch Kids']); // the only sold-out gadget in the seed
});
