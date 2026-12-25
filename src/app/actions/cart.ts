'use server';
/**
 * Cart server actions for SIGNED-IN users (M3). Each one checks the user on the server
 * (a server action is a public POST endpoint) and uses the user's own Supabase client, so RLS
 * keeps every user inside their own cart. Every action returns the fresh cart.
 *
 * All return CartResult<CartView>: { ok: true, data: cart, message? } | { ok: false, code, message }
 *   message on success = a note to show, e.g. "Only 3 available. Your cart has 3."
 *   code 'login_required' = not logged in: use the guest cart (src/lib/cart/guest.ts).
 *
 * Mira (UI) examples (Client Components):
 *
 *   const res = await addToCart(product.id, 1);
 *   if (!res.ok && res.code === 'login_required') addGuestItem(product.id, 1);
 *   else if (!res.ok) showError(res.message);
 *   else { setCart(res.data); if (res.message) showToast(res.message); }
 *
 *   await updateCartItem(line.productId, 3);     // 0 removes the line
 *   await removeFromCart(line.productId);
 *   await clearCart();
 *
 *   // After login / sign up (see syncGuestCart in src/lib/cart/guest.ts):
 *   const res = await syncGuestCart(mergeGuestCart);
 *
 *   // Checkout button: only the lines that are OK
 *   await startCheckout(cart.checkoutLines);
 */
import { revalidatePath } from 'next/cache';
import type { CartLine, CartView } from '../../types/db';
import {
  addToCartCore,
  clearCartCore,
  getCartCore,
  mergeGuestCartCore,
  removeFromCartCore,
  updateCartItemCore,
  type MergeSummary,
} from '../../lib/cart/cart';
import { createCartDeps } from '../../lib/cart/server';
import type { CartResult } from '../../lib/cart/types';

/** The cart page is per user and dynamic; this only refreshes it if it is open in a cached segment. */
function refresh<T>(res: CartResult<T>): CartResult<T> {
  if (res.ok) revalidatePath('/cart');
  return res;
}

export async function getCart(): Promise<CartResult<CartView>> {
  return getCartCore(await createCartDeps());
}

export async function addToCart(productId: string, qty = 1): Promise<CartResult<CartView>> {
  return refresh(await addToCartCore(await createCartDeps(), productId, qty));
}

export async function updateCartItem(productId: string, qty: number): Promise<CartResult<CartView>> {
  return refresh(await updateCartItemCore(await createCartDeps(), productId, qty));
}

export async function removeFromCart(productId: string): Promise<CartResult<CartView>> {
  return refresh(await removeFromCartCore(await createCartDeps(), productId));
}

export async function clearCart(): Promise<CartResult<CartView>> {
  return refresh(await clearCartCore(await createCartDeps()));
}

/** Guest cart (localStorage) → account. Call right after login; then clear localStorage if ok. */
export async function mergeGuestCart(lines: CartLine[]): Promise<CartResult<MergeSummary>> {
  return refresh(await mergeGuestCartCore(await createCartDeps(), lines));
}
