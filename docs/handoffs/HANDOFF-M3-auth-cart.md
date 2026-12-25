# Circuit Cart: M3 auth + cart, server side (Jarvis, 2026-12-11)

Para kay Mira (at Jack). Login / sign up / logout, cart ng naka-login (add / update / remove / clear), at ang pag-merge ng guest cart (localStorage) sa account pagka-login. Nakapatong sa M1 (database), M4 (checkout) at M5 (admin). UI (login form, cart page, header badge) = kay Mira.

## Laman
```
supabase/migrations/20261211000004_cart.sql  BAGO: cart_add_item, cart_set_qty, cart_merge_guest + trigger na nag-aalis ng nabiling items sa cart
src/app/actions/cart.ts             SERVER ACTIONS: getCart, addToCart, updateCartItem, removeFromCart, clearCart, mergeGuestCart
src/app/actions/auth.ts             SERVER ACTIONS: signIn, signUp, signOut
src/app/auth/confirm/route.ts       GET /auth/confirm (link sa confirmation email)
src/proxy.ts                        Next 16 proxy (dating "middleware"): nire-refresh ang login cookie
src/lib/supabase/proxy.ts           updateSession() para sa proxy
src/lib/cart/guest.ts               PARA SA BROWSER: guest cart sa localStorage + syncGuestCart()
src/lib/cart/lines.ts               limits at paglilinis ng cart lines (pareho sa browser at server)
src/lib/cart/cart.ts                logic ng cart (walang Next/Supabase, may tests)
src/lib/cart/repo.ts                DB steps gamit ang client ng NAKA-LOGIN na user (hindi secret key)
src/lib/cart/server.ts              loadCart() para sa cart page (Server Component)
src/lib/cart/types.ts               CartResult, error codes
src/lib/auth/core.ts                logic ng login/sign up/logout/confirm + safeNextPath()
src/lib/auth/server.ts, user.ts     Supabase Auth wiring; verifiedUser() (getUser, hindi getSession)
src/types/db.ts                     BINAGO: cart functions + CartView, CartLineView, CartProduct, CartMergeResult
test/                               54 bagong test (tingnan sa ibaba)
```
Walang binago sa `queries.ts`. Para sa guest cart page: `getProductsByIds(db, ids)` (M1).

## Daloy
1. **Guest** (hindi naka-login): cart sa localStorage lang (`addGuestItem`, `setGuestQty`...). Product id + qty lang ang naka-save, walang presyo.
2. **Login / sign up** → `signIn` / `signUp` action → pagka-ok: `syncGuestCart(mergeGuestCart)` → ang guest cart ay pumapasok sa account; nililinis ang localStorage **kapag na-save lang ng server**.
3. **Naka-login**: `addToCart`, `updateCartItem`, `removeFromCart`, `clearCart`. Bawat isa ay nagbabalik ng bagong `CartView`.
4. **Checkout** (M4): `startCheckout(cart.checkoutLines)`.
5. **Pagkabayad** (M4 webhook): kusang inaalis sa cart ang mga nabili (trigger). Kapag mas marami ang nasa cart kaysa sa nabili, ang nabili lang ang ibinabawas.

## Para kay Mira (UI)
Lahat ng cart action: `{ ok: true, data: CartView, message? }` o `{ ok: false, code, message }`.

- **Add to cart** (product page, Client Component):
  ```ts
  const res = await addToCart(product.id, 1);
  if (!res.ok && res.code === 'login_required') addGuestItem(product.id, 1);   // guest
  else if (!res.ok) setError(res.message);                                     // hal. "Sorry, this item is out of stock."
  else { setCart(res.data); if (res.message) toast(res.message); }             // hal. "Only 3 available. Your cart has 3."
  ```
  Tip: kung alam na ng page na guest (walang user sa layout), diretso na sa `addGuestItem` para walang server call.
- **Cart page** `src/app/(shop)/cart/page.tsx` (Server Component): `const cart = await loadCart();` → `null` = guest: ipakita ang guest cart (Client Component: `readGuestCart()` + `getProductsByIds()` para sa presyo).
- **`CartView`**: `lines[]` (`productId`, `qty`, `product`, `status`, `lineTotalCents`), `itemCount` (header badge), `subtotalCents` (walang shipping pa; ₱150, libre mula ₱3,000 sa checkout), `hasProblems`, `checkoutLines`.
  `status`: `ok` · `low_stock` (mas marami sa stock: "Only {product.stock} left", ipababa ang qty) · `out_of_stock` · `unavailable` (`product` = null; itinago o binura: ipakita ang "Remove" lang). Kapag `hasProblems`, magpakita ng paalala; ang Checkout ay `checkoutLines` lang (mga `ok`).
- **Qty / remove**: `updateCartItem(id, qty)` (0 = alis), `removeFromCart(id)`, `clearCart()`. `code: 'not_found'` = naalis na sa ibang tab: i-refresh.
- **Header badge**: naka-login = `cart.itemCount`; guest = `guestCartCount()` at makinig sa `window` event `GUEST_CART_EVENT`.
- **Login form** (`src/app/(shop)/login/page.tsx` + Client Component):
  ```ts
  const [state, formAction, pending] = useActionState(signIn, null);
  // fields: email, password, hidden next = searchParams.next ?? '/'
  useEffect(() => {
    if (!state?.ok) return;
    (async () => {
      const res = await syncGuestCart(mergeGuestCart);   // guest cart → account
      if (res?.message) toast(res.message);             // hal. "Cart saved. 1 item is out of stock."
      router.replace(state.data.next);
      router.refresh();
    })();
  }, [state]);
  ```
  Error: `state.message`, `state.fieldErrors?.email` / `?.password`. `?error=confirm_failed` sa URL → "Expired na ang link. Mag-log in o mag-sign up ulit."
- **Sign up**: `useActionState(signUp, null)`; fields `fullName`, `email`, `password` (8–72), `confirmPassword`, `next`. Kapag `state.data.needsEmailConfirmation` → ipakita ang `state.message` ("Check your email..."). Kapag hindi, gaya ng login (sync + redirect).
- **Logout**: `<form action={signOut}><button>Log out</button></form>` → bumabalik sa `/`.
- **Cart page na naka-login**: tawagin din ang `syncGuestCart(mergeGuestCart)` minsan sa mount (para sa nag-confirm ng email sa link, hindi dumaan sa login form).
- Mga `code` ng cart: `login_required`, `invalid_input`, `unavailable`, `out_of_stock`, `cart_full`, `not_found`, `server_error`.
  Mga `code` ng auth: `invalid_input`, `invalid_credentials`, `email_not_confirmed`, `account_exists`, `weak_password`, `rate_limited`, `server_error`.

## Setup (Mira, sa bahay)
1. Walang bagong package. Ilagay ang files; `npx supabase db push` (migration 4).
2. **Proxy:** kung may `src/middleware.ts` na sa M0 scaffold, isa lang ang itira (Next 16: `proxy.ts`, function `proxy`), at tawagin ang `updateSession()`.
3. **Supabase → Authentication → URL Configuration**: Site URL = `http://localhost:3000` (dev) / site sa Vercel; Redirect URLs: idagdag ang `http://localhost:3000/auth/confirm**` at `https://<site>/auth/confirm**`.
4. **Email template** (Authentication → Emails → Confirm signup), mungkahi: palitan ang link ng
   `{{ .RedirectTo }}&token_hash={{ .TokenHash }}&type=email`
   (gumagana kahit buksan sa ibang browser o phone). Kung hindi papalitan, gagana rin ang default link pero sa parehong browser lang.
   Para sa mabilis na demo: pwedeng i-off ang "Confirm email"; diretso nang naka-login pagka-sign up.
5. `tsconfig`: `"jsx"` ay `react-jsx` o `preserve` (default ng Next).

## Mga desisyon (pwedeng palitan)
- **Merge rule:** kapag nasa guest cart at account cart ang parehong product, ang **mas malaking qty** ang itinitira (hindi pinagsasama). Dahilan: ligtas kahit maulit ang merge (retry, double click, dalawang tab), hindi dodoble ang cart.
- Qty ay pinapababa sa stock at sa 99; max 50 ibang product bawat cart (pareho sa checkout).
- Hindi pa binabawasan ang stock sa cart; sa pagbabayad lang (M4). Muling chine-check ng checkout ang stock.
- Password: 8–72 characters (sa sign up). Pareho ang mensahe kapag mali ang email o password (hindi nalalaman kung may account ang email).
- Walang "forgot password" pa (pwedeng idagdag sa M6 gamit ang parehong `/auth/confirm` route, `type=recovery`).

## Mga proteksyon
- Bawat cart action: `getUser()` (verified sa Supabase Auth) bago kahit anong DB call. Client ng naka-login na user ang gamit, kaya RLS ("cart: own rows") ang huling bantay.
- Ang 3 SQL function ay `security invoker` (RLS pa rin), bawal sa `anon`, at tumatanggi kapag walang user id sa token.
- `next` pagkatapos mag-login: path lang sa site na ito (`//evil.com`, `https://...`, `/\evil.com`, control characters, at `/login` loop: bawal → `/`).
- Hindi ibinabalik o nilo-log ang password.
- Guest cart galing localStorage = hindi pinagkakatiwalaan: sirang lines ay nilalaktawan (hindi pumapalya ang buong merge), at chine-check ulit sa DB.

## Mga test (lahat pumasa, 2026-12-11)
| File | Ilan | Ano |
|---|---|---|
| `test/cart.test.ts` | 17 | guest = walang DB call, add/update/remove/clear, cap sa stock na may mensahe, sirang input, CartView (status, subtotal, checkoutLines), merge (mas malaking qty, ulit = pareho, magulong localStorage, 50 max) |
| `test/guest-cart.test.ts` | 7 | localStorage helper: limits, sira/binagong data, blocked storage, event, `syncGuestCart` (nililinis lang kapag ok) |
| `test/auth.test.ts` | 11 | `safeNextPath` (16 na masamang halimbawa), login/sign up/logout/confirm, error mapping, hindi lumalabas ang password |
| `test/cart-repo.test.ts` | 5 | HTTP requests sa Supabase (fake fetch): token ng user, RPC names, error codes |
| `test/cart-actions.test.ts` | 5 | MISMONG `actions/cart.ts`, `actions/auth.ts` at `/auth/confirm` route (cookies → Supabase): guest/customer, login cookie, redirect |
| `test/cart.pg.test.ts` | 9 | END-TO-END sa local Postgres 16 bilang `authenticated`: RLS (hindi makita/mabago ni Ben ang cart ni Ana), cap, 50 limit, merge, anon bawal, pagkabayad → naalis sa cart (M4 webhook gumagana pa) |

Kasama pa ring pumasa: 42 DB test ng M1, lahat ng lumang test ng M1/M4/M5 (74 unit + 3 route + 4 admin actions + 6 + 9 pg), `tsc --strict`, `next build` (Next 16.5.1, may Proxy), at **`next start` + curl**: `/` 200, `/cart` (guest) 200, sirang confirm link → `/login?error=confirm_failed`, walang secret key sa client bundle.

Mga command:
```
npx tsx --test test/cart.test.ts test/guest-cart.test.ts test/auth.test.ts test/cart-repo.test.ts
npx tsx --conditions=react-server --experimental-test-module-mocks --test test/cart-actions.test.ts
test/run_pg_cart_test.sh "-h localhost -U postgres"     (local test server LANG, hindi Supabase)
```

**Hindi pa nasusubok:** totoong Supabase (Auth emails, PostgREST, cookies sa browser). Gagawin pagkatapos ng M0.
