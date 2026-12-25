# Circuit Cart

Full-stack ecommerce demo: a gadget shop (audio, chargers, wearables, smart home) with prices in ₱.
Portfolio project, **Concept / Demo**. Brands are made up; payments run in Stripe **test mode** only.

**Stack:** Next.js 16 (App Router) + TypeScript + Tailwind 4 · Supabase (Postgres, Auth, Storage, RLS) · Stripe Checkout (test) · node:test + tsx · Vercel

## Run it (Windows)

Double-click `start-circuit-cart.bat`. The first run installs packages (a few minutes), then opens http://localhost:3000.

Or by hand: `npm install` → `npm run dev`.

### Demo mode

With no Supabase keys in `.env.local`, the shop runs in **demo mode**: the 40 sample gadgets from the seed,
search, filters, sort, paging, product pages and a guest cart (saved in the browser) all work.
Login and checkout are switched off and a banner says so. Add the keys (see `.env.example`) and the same
pages switch to the real database automatically.

The demo catalog (`src/lib/shop/demo-data.ts`) is exported from `supabase/seed.sql` loaded into Postgres,
so it has the exact shape of `src/types/db.ts`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on port 3000 |
| `npm run build` / `npm start` | Production build / serve it |
| `npm test` | 148 unit tests (catalog, cart, auth, checkout, webhook, admin, demo mode) |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | ESLint |
| `bash test/run_pg_*.sh "-h localhost -U postgres"` | End-to-end DB tests on a **local** Postgres 16 (never Supabase) |

## Folders

```
src/app/(shop)/      storefront pages: home, products, product, cart, login, checkout/success
src/app/actions/     server actions: cart, auth, checkout (Stripe), admin, shop (guest cart prices)
src/app/admin/       admin area: dashboard, products, orders
src/app/api/stripe/  Stripe webhook
src/components/      UI pieces (product card, art, cart, forms)
src/lib/shop/        store.ts picks real vs demo data; demo.ts + demo-data.ts for demo mode
src/lib/             queries, catalog helpers, cart, auth, checkout, admin logic
supabase/            migrations (tables, RLS, checkout, cart, admin) + seed (40 gadgets)
docs/handoffs/       backend notes M1–M5
```

## Status (2026-12-11)

- Done: database + RLS (M1), catalog (M2), auth + cart server side (M3), Stripe checkout + webhook (M4), admin logic (M5), Next.js app + storefront UI with demo mode, admin UI (dashboard, products, photos, orders).
- Next: Supabase project + `npx supabase db push` + seed, Stripe test keys, order history page, Vercel deploy, README diagram.

## Notes

- `cacheComponents` is off in `next.config.ts`: every page reads the login cookie, and the webhook/confirm routes use route segment config.
- Product images are placeholders (category icons) until real photos are uploaded through the admin.
- Never commit `.env.local`. Only `.env.example` is in the repo.
