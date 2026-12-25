# Circuit Cart: M5 admin + RBAC, logic (Jarvis, 2026-12-11)

Para kay Mira (at Jack). Server actions at logic ng `/admin`: products CRUD + image upload, order status, dashboard. May role check sa server sa BAWAT action, at RLS pa rin sa database. Nakapatong sa M1 (database) at M4 (checkout). UI (forms, tables, nav) = kay Mira.

## Laman
```
supabase/migrations/20261211000003_admin.sql   BAGO: status guard + restock trigger, admin_order_counts(), storage select policy
src/app/actions/admin.ts            SERVER ACTIONS: createProduct, updateProduct, setProductActive, deleteProduct,
                                    uploadProductImage, removeProductImage, reorderProductImages, updateOrderStatus
src/app/admin/layout.tsx            guard ng lahat ng /admin page (guest → /login, customer → 404)
src/lib/admin/server.ts             requireAdminPage(), loadAdminDashboard(), createAdminDeps() (Next wiring)
src/lib/admin/auth.ts               requireAdmin(): getUser() (verified) + role mula sa profiles; fail-closed
src/lib/admin/products.ts           logic ng products + images
src/lib/admin/orders.ts             logic ng order status + dashboard
src/lib/admin/validate.ts           check ng form, slug, presyo, specs, image bytes
src/lib/admin/repo.ts               DB/storage steps gamit ang client ng NAKA-LOGIN na admin (hindi secret key)
src/lib/admin/run.ts, types.ts      role check wrapper, ActionResult, error codes
src/types/db.ts                     BINAGO: dagdag na admin_order_counts sa Functions
src/lib/queries.ts                  BINAGO: comment lang sa updateOrderStatus (gamitin ang server action)
test/                               49 bagong test (tingnan sa ibaba)
```

## 3 pader ng RBAC
1. **`/admin` layout**: hindi naka-login → `/login?next=/admin`; customer → 404 (hindi nalalaman na may admin area).
2. **Bawat server action**: `requireAdmin()` muna bago kahit anong DB call. Kailangan ito dahil public POST endpoint ang server action (pwedeng tawagin kahit hindi binubuksan ang page).
3. **Database**: client ng naka-login na user ang gamit (hindi service role), kaya RLS at storage policies pa rin ang huling bantay. Bago sa migration 3:
   - Status ng order: `pending → paid|cancelled`, `paid → shipped|cancelled`, `shipped → delivered` lang. Kahit tawagin ang REST API nang diretso, tinatanggihan ang laktaw o pabalik.
   - Walang naka-login (kahit admin) na makakapag-`paid`; ang webhook lang (`mark_order_paid`, may bawas-stock).
   - `paid → cancelled`: ibinabalik ang stock (maliban kung may `stock_issue`, aayusin nang mano-mano).

## Para kay Mira (UI)
Lahat ng action ay nagbabalik ng `{ ok: true, data, message? }` o `{ ok: false, code, message, fieldErrors? }`.

- **Dashboard** `src/app/admin/page.tsx` (Server Component):
  ```ts
  const d = await loadAdminDashboard();   // { today, lastDays, salesByDay, statusCounts, toShip, stockIssues, lowStock }
  ```
  Pera = centavos, laging `formatPeso()`.
- **Bagong product** (Client Component):
  ```ts
  const [state, formAction, pending] = useActionState(createProduct, null);
  ```
  Mga field: `name`, `slug` (blangko = mula sa name), `brand`, `description`, `price` (pesos, hal. `1,299.50`), `compareAt` (blangko o mas mataas sa price), `stock`, `categoryId` (`listCategories()`), `specs` (textarea, isang `Label: value` bawat linya), `isActive`, `isFeatured` (checkbox). Error bawat field: `state.fieldErrors?.price`.
- **Edit**: `const save = updateProduct.bind(null, product.id)` + hidden `<input name="updatedAt" value={product.updated_at}>`. Kapag may ibang nag-edit → `code: 'conflict'` ("Refresh..."). Pagkatapos ng image upload/remove, mag-`router.refresh()` para bago ang `updatedAt` ng form.
- **Images**: `<input type="file" name="image" accept="image/jpeg,image/png,image/webp">` + `uploadProductImage.bind(null, id)`. JPEG/PNG/WebP lang, max 2 MB, max 8 bawat product. Unang image = main photo (`reorderProductImages(id, urls)`). `removeProductImage(id, url)`.
- **Hide/Delete**: `setProductActive(id, false)` para itago. `deleteProduct(id)` → kapag may order na ang product: `code: 'has_orders'`, imungkahing itago na lang.
- **Orders**: listahan/detalye gamit ang `listAllOrders()` / `getOrder()` sa `queries.ts`. Menu ng status = `nextStatuses(order.status)` (tanggalin ang `paid` sa menu). `updateOrderStatus(order.id, order.status, 'shipped')`. Sa `paid → cancelled` may paalala sa `message`: i-refund sa Stripe dashboard (test mode). Magpakita ng badge kapag `stock_issue = true`.
- **Error codes**: `login_required`, `forbidden`, `invalid_input`, `not_found`, `conflict`, `slug_taken`, `has_orders`, `invalid_image`, `too_many_images`, `invalid_status`, `server_error`.

## Setup (Mira, sa bahay)
1. Walang bagong package. Ilagay ang files; i-apply ang migration: `npx supabase db push`.
2. **`next.config`**: default na 1 MB lang ang server action body, kaya hindi aabot ang 2 MB na image. Idagdag:
   ```js
   experimental: { serverActions: { bodySizeLimit: '3mb' } }
   ```
3. Kailangan ang `/login` page na tumatanggap ng `?next=` (M3).

## Mga desisyon (pwedeng palitan)
- Low stock = 5 pababa (`LOW_STOCK_THRESHOLD` sa `src/lib/admin/orders.ts`). Dashboard: ngayong araw + huling 7 araw (Manila time).
- Hindi binubura ang product na may order na (para buo ang order history); itago na lang.
- Ang refund ay mano-mano sa Stripe dashboard (test mode). Walang auto-refund sa demo.

## Naayos habang nagte-test
- **Storage (M1 migration 2):** walang `select` policy para sa admin sa `storage.objects`, kaya hindi mabubura ng admin ang image (kailangan ng Supabase Storage ang select + delete). Naidagdag sa migration 3. Napatunayan: walang policy → 0 row nabura; may policy → nabura.
- **Auth:** tinatanggihan na ang kakaibang sagot ng `getUser()` na walang user id (dati, puwedeng ituring na user). Fail-closed pa rin dati, pero mas mahigpit na ngayon.

## Mga test (lahat pumasa, 2026-12-11)
| File | Ilan | Ano |
|---|---|---|
| `test/admin.test.ts` | 27 | role check (guest/customer: walang naisulat sa DB), form check, slug, presyo, specs, image bytes (hindi pangalan), lumang form → conflict, has_orders, image cleanup, order steps, dashboard |
| `test/admin-repo.test.ts` | 9 | HTTP requests sa Supabase REST + Storage (fake fetch): token ng user, hindi secret key; error codes |
| `test/admin-actions.test.ts` | 4 | MISMONG `src/app/actions/admin.ts` at `admin/layout.tsx` (cookies → Supabase → role check), guest/customer/admin |
| `test/admin.pg.test.ts` | 9 | END-TO-END sa local Postgres 16 bilang `authenticated` + JWT (gaya ng PostgREST): buong product flow, customer na nilaktawan ang role check → RLS pa rin ang humarang, status guard, restock, webhook ng M4 gumagana pa |

Kasama pa ring pumasa: 42 DB test ng M1, 9 query test, 38 test ng M4, `tsc --strict`, at `next build` (Next 16.5) sa maliit na test app (walang secret key sa client bundle).

Mga command:
```
npx tsx --test test/admin.test.ts test/admin-repo.test.ts
npx tsx --conditions=react-server --experimental-test-module-mocks --test test/admin-actions.test.ts
test/run_pg_admin_test.sh "-h localhost -U postgres"     (local test server LANG, hindi Supabase)
```

**Hindi pa nasusubok:** totoong Supabase (PostgREST + Storage API). Ang local test ay ginagaya ang auth/storage (`test/supabase-stub.sql`). Gagawin pagkatapos ng M0.
