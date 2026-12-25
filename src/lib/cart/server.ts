/**
 * Next.js wiring for the cart: the signed-in user's Supabase client (RLS on). Never the secret key.
 *
 * Mira: for the cart PAGE (Server Component) you can load the cart directly:
 *
 *   import { loadCart } from '@/lib/cart/server';
 *   const cart = await loadCart();     // CartView, or null when not logged in (show the guest cart)
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CartView, Database } from '../../types/db';
import { verifiedUser } from '../auth/user';
import { createClient } from '../supabase/server';
import { getCartCore, type CartDeps } from './cart';
import { supabaseCartRepo } from './repo';

export function cartDepsFor(db: SupabaseClient<Database>): CartDeps {
  return { currentUser: () => verifiedUser(db), repo: supabaseCartRepo(db) };
}

export async function createCartDeps(): Promise<CartDeps> {
  return cartDepsFor(await createClient());
}

export async function loadCart(): Promise<CartView | null> {
  const res = await getCartCore(await createCartDeps());
  if (res.ok) return res.data;
  if (res.code === 'login_required') return null;
  throw new Error(res.message); // shows the nearest error.tsx
}
