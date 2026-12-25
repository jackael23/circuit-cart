# Circuit Cart: M4 checkout (Jarvis, 2026-12-11)

Para kay Mira (at Jack). Stripe Checkout (TEST mode) + webhook. Nakapatong sa M1 database (`create_pending_order`, `mark_order_paid`); walang bagong migration.

## Laman
```
.env.example                              mga pangalan ng env (walang value)
src/app/actions/checkout.ts               SERVER ACTION: startCheckout(cartLines) → { ok, url } o { ok:false, code, message }
src/app/api/stripe/webhook/route.ts       POST /api/stripe/webhook (Stripe → dito)
src/lib/checkout.ts                       logic ng checkout (check ng cart, shipping, Stripe session params)
src/lib/stripe-webhook.ts                 logic ng webhook (signature, paid/expired/failed, amount check)
src/lib/orders-repo.ts                    DB steps gamit ang secret (service role) client
src/lib/env.ts                            env reader; TUMATANGGI ng live Stripe key (sk_live_)
src/lib/stripe.ts                         Stripe client
src/lib/supabase/server.ts                Supabase client ng naka-login na user (cookies, may RLS)
src/lib/supabase/admin.ts                 Supabase secret client (server only)
src/types/db.ts                           BINAGO: orders.Update may stripe_session_id + shipping_address (server lang)
src/lib/queries.ts                        DAGDAG: getOrderBySessionId() para sa success page
test/                                     38 bagong test (tingnan sa ibaba)
```

## Daloy
1. Cart page → `startCheckout([{ productId, qty }])`. Product id at qty LANG ang galing browser; presyo galing DB.
2. Server: kailangan naka-login → `create_pending_order()` → Stripe Checkout Session (PHP, address sa PH lang, 31 minuto bago mag-expire) → ibinabalik ang `url`.
3. Customer nagbabayad sa page ng Stripe (test card `4242 4242 4242 4242`, kahit anong future date at CVC).
4. Stripe → `/api/stripe/webhook` → `mark_order_paid()` (bawas stock, save address). Kapag hindi nagbayad: `checkout.session.expired` → order `cancelled`.
5. Babalik sa `/checkout/success?session_id=...`.

## Para kay Mira (UI)
- **Cart button:**
  ```ts
  const res = await startCheckout(lines);
  if (res.ok) window.location.assign(res.url);
  else if (res.code === 'login_required') router.push('/login?next=/cart');
  else setError(res.message);   // hal. "Not enough stock for Kidlat 65W Charger"
  ```
  Mga `code`: `login_required`, `empty_cart`, `invalid_cart`, `unavailable`, `out_of_stock`, `server_error`.
- **Success page** `src/app/(shop)/checkout/success/page.tsx`: `getOrderBySessionId(db, searchParams.session_id)`. Kung `status === 'pending'` pa: "Confirming your payment..." at i-refresh pagkalipas ng ilang segundo (darating ang webhook). Kung `null`: "Order not found".
- **Cancel:** bumabalik sa `/cart?checkout=cancelled`: magpakita ng maliit na "Checkout cancelled" na mensahe. Buo pa rin ang cart.
- Kung may `src/lib/supabase/server.ts` na sa M0 scaffold: isa lang ang itira (parehong hugis: `await createClient()`).
- Imports sa M4 files ay relative (`../../lib/...`), kaya gagana kahit wala ang `@/` alias.

## Setup (Mira, sa bahay)
1. `npm i stripe server-only @supabase/supabase-js @supabase/ssr` at `npm i -D tsx pg @types/pg`
2. `.env.local`: punan ayon sa `.env.example`. **Test key lang** (`sk_test_...`); tatanggihan ng app ang live key.
3. Local webhook: i-install ang Stripe CLI → `stripe login` → `stripe listen --forward-to localhost:3000/api/stripe/webhook` → kopyahin ang `whsec_...` sa `STRIPE_WEBHOOK_SECRET`.
4. Vercel (pagkatapos ng go ni Jack para sa deploy): Stripe Dashboard (test mode) → Webhooks → endpoint `https://<site>/api/stripe/webhook`, piliin ang 4 na event: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`. Ibang `whsec_` ito kaysa sa local.
5. **Paalala sa Stripe account (M0):** hindi pa nag-o-onboard ng account ang Stripe para sa Philippines. Sa pagkakaalam ko, gumagana ang test mode kahit hindi pa "activated" ang account; kapag nagtanong ng bansa sa signup, piliin ang supported na bansa (test lang naman, walang payout). Pakisabi kay Jarvis kung may harang.

## Mga desisyon (pwedeng palitan)
- **Shipping:** ₱150 flat, LIBRE mula ₱3,000 (`src/lib/checkout.ts`, `SHIPPING_FEE_CENTS` / `FREE_SHIPPING_MIN_CENTS`).
- **Address:** kinukuha sa page ng Stripe (PH lang), sine-save sa `orders.shipping_address` pagkabayad.
- **Login required** bago mag-checkout (kailangan ng `user_id` ang order). Guest checkout: wala muna.
- Bawat click ng Checkout ay bagong pending order; ang hindi nabayaran ay nagiging `cancelled` pagkalipas ng 31 minuto (expired event).

## Mga proteksyon
- Webhook: bawal kapag mali o walang signature (400); raw body ang chine-check.
- Hindi mamarkahang paid kapag iba ang `amount_total` o currency kaysa sa order sa DB.
- Idempotent: kahit ilang beses ulitin ng Stripe ang event, isang beses lang ang bawas sa stock.
- Database error → 500, kaya uulitin ng Stripe mamaya.
- Nabayaran pero cancelled na ang order → hindi ginagalaw, may log na "Refund it in the Stripe dashboard" para sa admin.
- Live-mode event → ini-ignore.

## Mga test (lahat pumasa, 2026-12-11)
| File | Ilan | Ano |
|---|---|---|
| `test/checkout.test.ts` | 12 | login, sirang cart input, presyo galing DB, Stripe params, shipping, Stripe down → cancel |
| `test/webhook.test.ts` | 10 | TOTOONG Stripe signature check (SDK, walang network), retry, maling amount, delayed payment, expired |
| `test/orders-repo.test.ts` | 7 | HTTP requests sa Supabase (fake fetch), error codes |
| `test/route.test.ts` | 3 | mismong `route.ts` POST + env, tumatanggi sa live key |
| `test/checkout.pg.test.ts` | 6 | END-TO-END sa local Postgres 16: checkout → webhook → paid; kulang na stock; dalawang buyer sa huling piraso; hindi kayang galawin ng customer ang server-only fields |

Kasama pa ring pumasa ang 42 DB test at 9 query test ng M1, `tsc --strict`, at `next build` (Next 16) sa isang maliit na test app.

Mga command:
```
npx tsx --test test/queries.test.ts test/checkout.test.ts test/webhook.test.ts test/orders-repo.test.ts
npx tsx --conditions=react-server --test test/route.test.ts
test/run_pg_checkout_test.sh "-h localhost -U postgres"     (local test server LANG, hindi Supabase; kailangan ang PG_TEST_URL kung may password)
```

**Hindi pa nasusubok:** totoong Stripe test account at totoong Supabase (gagawin pagkatapos ng M0, gamit ang `stripe listen` + card 4242).
