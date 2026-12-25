/**
 * Shared types for the signed-in cart (M3).
 *
 * Every cart server action returns a CartResult:
 *   { ok: true, data, message? }  |  { ok: false, code, message }
 */
export type CartErrorCode =
  | 'login_required' // not signed in: the UI should use the guest cart instead
  | 'invalid_input' // bad product id or qty
  | 'unavailable' // product hidden or deleted
  | 'out_of_stock'
  | 'cart_full' // 50 different products max
  | 'not_found' // line is not in the cart (removed in another tab): refresh
  | 'server_error';

export class CartError extends Error {
  constructor(
    readonly code: CartErrorCode,
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'CartError';
  }
}

export type CartResult<T> = { ok: true; data: T; message?: string } | { ok: false; code: CartErrorCode; message: string };

export type CartUser = { id: string; email: string | null };
