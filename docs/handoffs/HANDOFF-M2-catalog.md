# Circuit Cart — M2 Catalog (queries) handoff

> Ginawa ni Jarvis, 2026-12-11 (sa cloud, go ni Jack 16:24). Para kay Mira (UI ng catalog).
> Delta lang ito: ilagay sa ibabaw ng M1 + M4 + M5 + M3. **Walang bagong migration, walang bagong package.**

## Mga file
```
src/lib/catalog.ts            BAGO: loadCatalogPage, loadProductPage, catalogHref, toggleBrand, pageNumbers, resultRange
src/lib/queries.ts            binago: prefix search (toPrefixQuery), getPriceRange, getProductBySlug = active lang, min/max swap
src/types/db.ts               binago: + PriceRange
test/catalog.test.ts          BAGO: 21 unit tests (URL ng Supabase requests + helpers)
test/catalog.pg.test.ts       BAGO: 8 tests sa totoong Postgres 16 bilang `anon`
test/run_pg_catalog_test.sh   BAGO: runner ng pg test (local lang, HINDI sa Supabase)
test/queries.test.ts          binago: bagong format ng search sa assertion
```

## Ano ang nagbago (contract: `queries.ts` + `db.ts`)
1. **Search ay prefix na.** Dati, buong salita lang ang tumatama ("earbuds" oo, "earb" hindi). Ngayon bawat salita ay simula ng salita sa name/brand/description: `"alon bu"` → Alon Buds Lite + Alon Buds Pro ANC. Buo ang hyphenated words (`usb-c`, `3-in-1`). Tinatanggal ang operators at quotes, kaya hindi masisira ng tinype ng user ang query.
2. **`getPriceRange(db, categorySlug?)`** → `{ minCents, maxCents } | null`, para sa placeholder o slider ng price filter.
3. **`getProductBySlug`**: active products lang, kahit admin. Hindi na lalabas sa storefront ang naka-hide na product (sa `/admin` ito ie-edit).
4. **`filtersFromSearchParams`**: kapag baligtad ang min at max (`min=5000&max=1000`), pinagpapalit na.

## Paano gamitin sa UI (`src/app/(shop)/`)
**Catalog page** `src/app/(shop)/products/page.tsx` (Server Component):
```tsx
const db = await createClient();                       // src/lib/supabase/server.ts
const data = await loadCatalogPage(db, await searchParams);
if (data.unknownCategory) notFound();
// data.result.items / total / page / pageCount
// data.categories, data.brands, data.priceRange, data.activeCategory, data.filters
```
- **Links** (sidebar, sort, pagination): laging `catalogHref(data.filters, { ...pagbabago })`. Bumabalik sa page 1 kapag ibang filter ang binago; nananatili ang lahat ng filter kapag `page` lang.
  - Sort: `catalogHref(f, { sort: 'price-asc' })`
  - Category: `catalogHref(f, { category: 'audio' })` / alisin: `{ category: undefined }`
  - Brand checkbox: `catalogHref(f, { brands: toggleBrand(f, 'Habi Gear') })`
  - Page: `catalogHref(f, { page: 3 })`
- **Pagination bar:** `pageNumbers(page, pageCount)` → `[1, '…', 4, 5, 6, '…', 10]`
- **"Showing 13–24 of 39":** `resultRange(data.result)`
- **Search box:** simpleng `<form action="/products">` na may `<input name="q">` (gumagana kahit walang JavaScript). Ilagay ang ibang filter bilang hidden inputs kung gusto mong manatili.
- **Price filter:** `data.priceRange` (centavos) → `formatPeso()` para sa placeholder. Ang `min`/`max` sa URL ay pesos.
- Walang resulta: `data.result.items.length === 0` → "Walang nahanap" + link na `catalogHref({}, {})`.

**Product page** `src/app/(shop)/products/[slug]/page.tsx`:
```tsx
const page = await loadProductPage(db, slug);
if (!page) notFound();
// page.product (may category.name/slug, specs: Record<string,string>), page.related (max 4)
```
Add to cart: `addToCart` sa `src/app/actions/cart.ts` (M3), o guest cart kapag hindi naka-login.

**Cache:** dynamic ang mga page (nakadepende sa URL at RLS). Kung gusto ng ISR sa product page, `export const revalidate = 60`. Nagre-`revalidatePath` na ang admin actions (M5) kapag may binagong product.

## Tests (lahat pumasa, 2026-12-11)
| Test | Bilang | Sinusuri |
|---|---|---|
| `test/catalog.test.ts` | 21 | URL na pinapadala sa Supabase (search, category, active, price range, related), loaders, links, pagination |
| `test/catalog.pg.test.ts` | 8 | Sa totoong Postgres 16 + lahat ng migration + seed, bilang `anon`: prefix search, usb-c / 3-in-1, search + category, sirang input, hidden product (RLS), price range, brands, sold out |

Kasama ring pumasa: lahat ng lumang test ng M1/M3/M4/M5 (42 DB test, 55 + 36 + 40 unit, 3 route, 4 + 5 action tests, 6 + 9 + 9 pg) at `tsc --strict`.

**Hindi pa nasubok:** sa totoong Supabase/PostgREST (hinihintay ang M0). Ang SQL sa pg test ay ang katumbas ng ipinapadala ng PostgREST, pero hindi mismong PostgREST ang tumakbo. Unang subukan pagkatapos ng M0: `/products?q=usb-c`, `/products?category=audio&sort=price-asc`, at `/products/tala-ring` habang naka-hide.

```
npx tsx --test test/catalog.test.ts test/queries.test.ts
test/run_pg_catalog_test.sh "-h localhost -U postgres"     # local Postgres lang
```
