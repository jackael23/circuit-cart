'use server';
/**
 * Storefront actions that work in both demo and real mode.
 * guestCartView: the browser sends only { productId, qty } lines; names, prices and stock
 * are looked up here, so a guest can never change a price.
 */
import type { CartLine, CartView } from '../../types/db';
import { getGuestCartView } from '../../lib/shop/store';

export async function guestCartView(lines: CartLine[]): Promise<CartView> {
  return getGuestCartView(lines);
}
