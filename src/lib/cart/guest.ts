/**
 * Guest cart in localStorage (browser only). Same line shape as the account cart: { productId, qty }.
 *
 * Mira (UI), in Client Components:
 *
 *   import { readGuestCart, addGuestItem, setGuestQty, removeGuestItem, syncGuestCart, GUEST_CART_EVENT } from '@/lib/cart/guest';
 *   import { mergeGuestCart } from '@/app/actions/cart';
 *
 *   // Not logged in: "Add to cart"
 *   addGuestItem(product.id, 1);                       // header badge: listen to GUEST_CART_EVENT
 *   // Logged in: use the server actions in src/app/actions/cart.ts instead.
 *
 *   // Right after a successful login/sign up (and once on the cart page when logged in):
 *   const res = await syncGuestCart(mergeGuestCart);   // moves the guest cart into the account, then clears it
 *   if (res?.ok && res.message) showToast(res.message); // e.g. "1 item is no longer available"
 *
 * Prices are never kept here: the cart page loads them with getProductsByIds() (queries.ts).
 * Every function is safe when localStorage is blocked (private mode): it just does nothing.
 */
import type { CartLine } from '../../types/db';
import { cleanCartLines, isProductId, MAX_CART_LINES, MAX_QTY } from './lines';

export const GUEST_CART_KEY = 'cc_guest_cart_v1';
/** Fired on window after every change, so a header badge can update. */
export const GUEST_CART_EVENT = 'cc:guest-cart';

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // blocked by the browser
  }
}

function notify() {
  try {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(GUEST_CART_EVENT));
  } catch {
    // ignore
  }
}

export function readGuestCart(storage: StorageLike | null = defaultStorage()): CartLine[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    return cleanCartLines(JSON.parse(raw)).lines;
  } catch {
    return []; // broken JSON: treat as empty
  }
}

/** Saves and returns what is REALLY stored now (so the UI never shows an unsaved cart). */
function write(lines: CartLine[], storage: StorageLike | null): CartLine[] {
  if (!storage) return [];
  try {
    if (lines.length === 0) storage.removeItem(GUEST_CART_KEY);
    else storage.setItem(GUEST_CART_KEY, JSON.stringify(lines));
  } catch {
    return readGuestCart(storage); // quota or blocked: nothing changed
  }
  notify();
  return lines;
}

/** Adds qty (default 1). Returns the new cart. A 51st product is not added. */
export function addGuestItem(productId: string, qty = 1, storage: StorageLike | null = defaultStorage()): CartLine[] {
  const lines = readGuestCart(storage);
  if (!isProductId(productId) || !Number.isInteger(qty) || qty < 1) return lines;
  const id = productId.toLowerCase();
  const line = lines.find((l) => l.productId === id);
  if (line) line.qty = Math.min(MAX_QTY, line.qty + qty);
  else if (lines.length < MAX_CART_LINES) lines.push({ productId: id, qty: Math.min(MAX_QTY, qty) });
  return write(lines, storage);
}

/** Sets the qty of one product; 0 removes it. */
export function setGuestQty(productId: string, qty: number, storage: StorageLike | null = defaultStorage()): CartLine[] {
  const id = typeof productId === 'string' ? productId.toLowerCase() : '';
  const lines = readGuestCart(storage);
  if (!Number.isInteger(qty) || qty < 0) return lines;
  if (qty === 0) return write(lines.filter((l) => l.productId !== id), storage);
  const line = lines.find((l) => l.productId === id);
  if (!line) return lines;
  line.qty = Math.min(MAX_QTY, qty);
  return write(lines, storage);
}

export function removeGuestItem(productId: string, storage: StorageLike | null = defaultStorage()): CartLine[] {
  return setGuestQty(productId, 0, storage);
}

export function clearGuestCart(storage: StorageLike | null = defaultStorage()): void {
  write([], storage);
}

/** Total pieces, for the header badge. */
export function guestCartCount(storage: StorageLike | null = defaultStorage()): number {
  return readGuestCart(storage).reduce((n, l) => n + l.qty, 0);
}

/**
 * After login: sends the guest cart to the server action `mergeGuestCart`, and clears
 * localStorage ONLY when the server saved it. Returns null when there was nothing to send.
 * If it fails (network, not logged in yet), the guest cart stays, so it can be tried again.
 */
export async function syncGuestCart<R extends { ok: boolean; message?: string }>(
  merge: (lines: CartLine[]) => Promise<R>,
  storage: StorageLike | null = defaultStorage(),
): Promise<R | null> {
  const lines = readGuestCart(storage);
  if (lines.length === 0) return null;
  let res: R;
  try {
    res = await merge(lines);
  } catch {
    return { ok: false, message: 'Could not save your cart. Please try again.' } as R;
  }
  if (res.ok) clearGuestCart(storage);
  return res;
}
