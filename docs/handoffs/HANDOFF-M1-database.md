# Circuit Cart: M1 database (Jarvis, 2026-12-11)

Para kay Mira (at Jack). Ito ang database at "contract" para sa UI. Ilagay ang mga folder sa ugat ng Next.js repo.

## Laman
```
supabase/
  migrations/20261211000001_init.sql     tables, RLS, checkout functions, sales_by_day
  migrations/20261211000002_storage.sql  bucket "product-images" (public read, admin write)
  seed.sql                               6 categories, 40 gadgets (made-up brands, walang images)
scripts/make_seed.py                     gumagawa ng seed.sql (i-edit dito, hindi sa seed.sql)
src/types/db.ts                          Database type + Product, Order, ProductFilters, CartLine...
src/lib/queries.ts                       lahat ng read query para sa UI + admin
src/lib/money.ts                         formatPeso(129900) → "₱1,299.00"
test/                                    DB tests (local Postgres) + query tests (walang server)
```

## Paano i-apply sa Supabase (Mira, sa bahay)
1. `npm i @supabase/supabase-js @supabase/ssr` at `npm i -D supabase tsx`
2. `npx supabase login` → `npx supabase link --project-ref <ref>`
3. `npx supabase db push` (ia-apply ang 2 migration)
4. Seed: buksan ang SQL Editor sa Supabase dashboard, i-paste ang `supabase/seed.sql`, Run. (Pwedeng ulitin, walang duplicate.)
5. Gawing admin si Jack pagkatapos niyang mag-sign up, sa SQL Editor:
   `update public.profiles set role = 'admin' where id = (select id from auth.users where email = '<email ni Jack>');`
   (huwag isulat ang email sa repo o sa notes)

## Mga patakaran para sa UI
- Pera = centavos (integer). Laging `formatPeso()` kapag ipapakita.
- Gamitin ang functions sa `queries.ts` (hal. `listProducts(db, filtersFromSearchParams(searchParams))`). Ipasa ang Supabase client mula sa `@supabase/ssr`.
- `images` ay walang laman sa seed: magpakita ng placeholder hangga't wala pang na-upload.
- Huwag gamitin ang service role key sa browser. Si Jarvis ang gagawa ng checkout (`create_pending_order` / `mark_order_paid`) sa server sa M4.
- Kapag may kailangang bagong query o column, sabihan si Jarvis sa drop-here, para iisa ang contract.

## Mga test (lahat pumasa, 2026-12-11)
- **42 DB tests** sa local Postgres 16: RLS (anon / customer / admin), hindi kayang gawing admin ang sarili, presyo galing DB (hindi sa browser), idempotent na webhook, stock na hindi bumababa sa 0 + `stock_issue` flag kapag naubusan, price snapshot sa lumang order, `sales_by_day`.
  `test/run_db_tests.sh "-h localhost -U postgres"` (local test server lang, HINDI sa Supabase)
- **9 query tests** (fake fetch, walang server): search/filter/sort/paging URL, bad input, error handling.
  `npx tsx --test test/queries.test.ts`
- `tsc --strict`: walang error.
- Hindi pa nasusubok sa totoong Supabase/PostgREST. Gagawin pagkatapos ng M0.

## Paalala
`test/supabase-stub.sql` ay para lang sa local test (ginagaya ang auth/storage ng Supabase). Huwag itong patakbuhin sa Supabase.
