/**
 * Cart logic for signed-in users (M3). Called by the server actions in src/app/actions/cart.ts.
 *
 *   guest:     cart in localStorage (src/lib/cart/guest.ts), no server calls
 *   logged in: cart in public.cart_items (these functions), checked with RLS
 *   login:     mergeGuestCartCore() moves the guest cart into the account
 *
 * Every function: verified user first, then the work, then the fresh cart is returned,
 * so the UI can redraw from one reply. Kept free of Next.js so it can be tested with fakes.
 */
import type { CartLine, CartLineView, CartMergeResult, CartView } from '../../types/db';
import { cleanCartLines, isProductId, MAX_QTY } from './lines';
import type { CartRepo, MergedLine, StoredCartLine } from './repo';
import { CartError, type CartResult, type CartUser } from './types';

export type CartDeps = {
  currentUser: () => Promise<CartUser | null>;
  repo: CartRepo;
  log?: (msg: string, err?: unknown) => void;
};

function logOf(deps: CartDeps) {
  return deps.log ?? ((msg: string, err?: unknown) => console.error(`[cart] ${msg}`, err ?? ''));
}

async function runCart<T>(
  deps: CartDeps,
  work: (user: CartUser) => Promise<{ data: T; message?: string }>,
): Promise<CartResult<T>> {
  try {
    let user: CartUser | null = null;
    try {
      user = await deps.currentUser();
    } catch {
      user = null;
    }
    if (!user) throw new CartError('login_required', 'Please log in to use your saved cart.');
    const { data, message } = await work(user);
    return message ? { ok: true, data, message } : { ok: true, data };
  } catch (err) {
    if (err instanceof CartError) {
      if (err.code === 'server_error') logOf(deps)(err.message, err.cause);
      return { ok: false, code: err.code, message: err.message };
    }
    logOf(deps)('unexpected error', err);
    return { ok: false, code: 'server_error', message: 'Something went wrong. Please try again.' };
  }
}

// --- input checks ------------------------------------------------------------

function productIdOf(value: unknown): string {
  if (!isProductId(value)) throw new CartError('invalid_input', 'Unknown product.');
  return value.toLowerCase();
}

function qtyOf(value: unknown, min: 0 | 1): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > MAX_QTY) {
    throw new CartError('invalid_input', `Quantity must be ${min} to ${MAX_QTY}.`);
  }
  return n;
}

// --- cart view ---------------------------------------------------------------

/** Turns stored rows into what the cart page shows. Exported for tests. */
export function buildCartView(rows: StoredCartLine[]): CartView {
  const lines: CartLineView[] = rows.map((row) => {
    const p = row.product;
    if (!p || !p.is_active) return { productId: row.productId, qty: row.qty, product: null, status: 'unavailable', lineTotalCents: 0 };
    const { is_active: _ignored, ...product } = p;
    const status = p.stock < 1 ? 'out_of_stock' : row.qty > p.stock ? 'low_stock' : 'ok';
    return {
      productId: row.productId,
      qty: row.qty,
      product,
      status,
      lineTotalCents: status === 'ok' ? p.price_cents * row.qty : 0,
    };
  });
  const ok = lines.filter((l) => l.status === 'ok');
  return {
    lines,
    itemCount: lines.reduce((n, l) => n + l.qty, 0),
    subtotalCents: ok.reduce((sum, l) => sum + l.lineTotalCents, 0),
    hasProblems: ok.length !== lines.length,
    checkoutLines: ok.map((l) => ({ productId: l.productId, qty: l.qty })),
  };
}

async function loadView(deps: CartDeps, user: CartUser): Promise<CartView> {
  return buildCartView(await deps.repo.listLines(user.id));
}

// --- actions -------------------------------------------------------------------

export function getCartCore(deps: CartDeps): Promise<CartResult<CartView>> {
  return runCart(deps, async (user) => ({ data: await loadView(deps, user) }));
}

export function addToCartCore(deps: CartDeps, productId: unknown, qty: unknown = 1): Promise<CartResult<CartView>> {
  return runCart(deps, async (user) => {
    const id = productIdOf(productId);
    const want = qtyOf(qty, 1);
    const before = (await deps.repo.listLines(user.id)).find((l) => l.productId === id)?.qty ?? 0;
    const now = await deps.repo.addItem(id, want);
    const view = await loadView(deps, user);
    const message = now < before + want ? `Only ${now} available. Your cart has ${now}.` : undefined;
    return { data: view, message };
  });
}

export function updateCartItemCore(deps: CartDeps, productId: unknown, qty: unknown): Promise<CartResult<CartView>> {
  return runCart(deps, async (user) => {
    const id = productIdOf(productId);
    const want = qtyOf(qty, 0);
    const saved = await deps.repo.setQty(id, want);
    const view = await loadView(deps, user);
    return { data: view, message: saved < want ? `Only ${saved} available. Your cart has ${saved}.` : undefined };
  });
}

export function removeFromCartCore(deps: CartDeps, productId: unknown): Promise<CartResult<CartView>> {
  return runCart(deps, async (user) => {
    await deps.repo.removeItem(user.id, productIdOf(productId));
    return { data: await loadView(deps, user) };
  });
}

export function clearCartCore(deps: CartDeps): Promise<CartResult<CartView>> {
  return runCart(deps, async (user) => {
    await deps.repo.clear(user.id);
    return { data: await loadView(deps, user) };
  });
}

export type MergeSummary = { cart: CartView; merged: MergedLine[]; dropped: number };

const PROBLEM_TEXT: Partial<Record<CartMergeResult, string>> = {
  capped: 'had less stock, so the quantity was lowered',
  unavailable: 'is no longer available',
  out_of_stock: 'is out of stock',
  cart_full: 'did not fit (50 items max)',
};

/** Sentence for the toast after login, or undefined when everything went in cleanly. */
export function mergeMessage(merged: MergedLine[], dropped: number): string | undefined {
  const parts: string[] = [];
  for (const [result, text] of Object.entries(PROBLEM_TEXT) as [CartMergeResult, string][]) {
    const n = merged.filter((m) => m.result === result).length;
    if (n > 0) parts.push(`${n} ${n === 1 ? 'item' : 'items'} ${text}`);
  }
  if (dropped > 0) parts.push(`${dropped} unreadable ${dropped === 1 ? 'line was' : 'lines were'} skipped`);
  return parts.length ? `Cart saved. ${parts.join('; ')}.` : undefined;
}

/**
 * Guest cart (localStorage) → account cart. Untrusted input: bad lines are skipped, not fatal.
 * Same product in both: the larger qty wins (not the sum), so calling it twice is harmless.
 */
export function mergeGuestCartCore(deps: CartDeps, rawLines: unknown): Promise<CartResult<MergeSummary>> {
  return runCart(deps, async (user) => {
    if (!Array.isArray(rawLines)) throw new CartError('invalid_input', 'Cart data is not readable.');
    const { lines, dropped } = cleanCartLines(rawLines);
    const merged: MergedLine[] = lines.length ? await deps.repo.mergeGuest(lines as CartLine[]) : [];
    const cart = await loadView(deps, user);
    return { data: { cart, merged, dropped }, message: mergeMessage(merged, dropped) };
  });
}
