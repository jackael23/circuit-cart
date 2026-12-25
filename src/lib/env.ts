/**
 * Server settings read from environment variables (.env.local on the laptop, Vercel settings online).
 * Names only here; values live in .env.local, never in the repo. See .env.example.
 *
 * Supabase has two key styles. Either works:
 *   new:    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (sb_publishable_...) + SUPABASE_SECRET_KEY (sb_secret_...)
 *   legacy: NEXT_PUBLIC_SUPABASE_ANON_KEY + SUPABASE_SERVICE_ROLE_KEY
 */
import 'server-only';

function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}. Add it to .env.local (see .env.example).`);
  return value;
}

export function supabaseUrl(): string {
  return required('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function supabasePublicKey(): string {
  return required(
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/** Bypasses RLS. Server only, never in the browser. */
export function supabaseSecretKey(): string {
  return required('SUPABASE_SECRET_KEY', process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function stripeSecretKey(): string {
  const key = required('STRIPE_SECRET_KEY', process.env.STRIPE_SECRET_KEY);
  // Portfolio demo: refuse live keys so no real card is ever charged.
  if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_')) {
    throw new Error('STRIPE_SECRET_KEY must be a TEST key (sk_test_...). This shop is a demo.');
  }
  return key;
}

export function stripeWebhookSecret(): string {
  return required('STRIPE_WEBHOOK_SECRET', process.env.STRIPE_WEBHOOK_SECRET);
}

/** Public address of the site, e.g. http://localhost:3000 or https://circuit-cart.vercel.app (no trailing slash). */
export function siteUrl(): string {
  const fromVercel = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined;
  return required('NEXT_PUBLIC_SITE_URL', process.env.NEXT_PUBLIC_SITE_URL ?? fromVercel).replace(/\/+$/, '');
}
