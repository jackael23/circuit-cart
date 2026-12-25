'use server';
/**
 * Server action: start Stripe Checkout for the signed-in user.
 *
 * Mira (UI), e.g. in the cart page's "Checkout" button (Client Component):
 *
 *   import { startCheckout } from '@/app/actions/checkout';
 *   const res = await startCheckout(cartLines);            // CartLine[] = { productId, qty }[]
 *   if (res.ok) window.location.assign(res.url);           // goes to Stripe's page
 *   else if (res.code === 'login_required') router.push('/login?next=/cart');
 *   else showError(res.message);                           // e.g. "Not enough stock for ..."
 *
 * Prices never come from the browser: only product ids and quantities are sent.
 */
import type { CartLine } from '../../types/db';
import { startCheckoutCore, type CheckoutResult } from '../../lib/checkout';
import { supabaseOrdersRepo } from '../../lib/orders-repo';
import { createAdminClient } from '../../lib/supabase/admin';
import { createClient } from '../../lib/supabase/server';
import { getStripe } from '../../lib/stripe';
import { siteUrl } from '../../lib/env';

export async function startCheckout(lines: CartLine[]): Promise<CheckoutResult> {
  const supabase = await createClient();
  // getUser() asks Supabase Auth to verify the session (getSession() alone trusts the cookie).
  const { data } = await supabase.auth.getUser();
  const user = data.user ? { id: data.user.id, email: data.user.email } : null;

  return startCheckoutCore(
    {
      repo: supabaseOrdersRepo(createAdminClient()),
      sessions: getStripe().checkout.sessions,
      siteUrl: siteUrl(),
    },
    user,
    lines,
  );
}
