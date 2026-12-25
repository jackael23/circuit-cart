/**
 * Shared types for the admin area (M5).
 *
 * Every admin server action returns an ActionResult, so the UI handles success and errors
 * the same way (works with React's useActionState):
 *
 *   const res = await deleteProduct(id);
 *   if (!res.ok) setError(res.message);              // res.fieldErrors for forms
 */
import type { OrderStatus, Product } from '../../types/db';

export type AdminErrorCode =
  | 'login_required' // not signed in
  | 'forbidden' // signed in, but not an admin
  | 'invalid_input' // form values are wrong (see fieldErrors)
  | 'not_found'
  | 'conflict' // someone else changed it first: refresh and try again
  | 'slug_taken'
  | 'has_orders' // product was ordered before: hide it instead of deleting
  | 'invalid_image'
  | 'too_many_images'
  | 'invalid_status' // order status change not allowed
  | 'server_error';

export type FieldErrors = Partial<Record<string, string>>;

export class AdminError extends Error {
  constructor(
    readonly code: AdminErrorCode,
    message: string,
    readonly fieldErrors?: FieldErrors,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AdminError';
  }
}

export type ActionResult<T = null> =
  | { ok: true; data: T; message?: string }
  | { ok: false; code: AdminErrorCode; message: string; fieldErrors?: FieldErrors };

export type AdminUser = { id: string; email: string | null };

/** What the product form sends, after checking. Images are managed by the image actions. */
export type ProductWriteInput = {
  name: string;
  slug: string;
  brand: string;
  description: string;
  specs: Record<string, string>;
  price_cents: number;
  compare_at_cents: number | null;
  stock: number;
  category_id: number;
  is_active: boolean;
  is_featured: boolean;
};

export type OrderStatusCount = { status: OrderStatus; orders: number; stockIssues: number };

export type AdminDashboard = {
  /** Paid/shipped/delivered orders, by day (Manila time), oldest first. */
  salesByDay: { day: string; orders: number; revenueCents: number }[];
  today: { orders: number; revenueCents: number };
  lastDays: { days: number; orders: number; revenueCents: number };
  /** Every status, 0 when none. */
  statusCounts: Record<OrderStatus, number>;
  /** Paid orders waiting to be shipped. */
  toShip: number;
  /** Paid orders where stock ran out during payment: check them by hand. */
  stockIssues: number;
  lowStock: Pick<Product, 'id' | 'name' | 'slug' | 'stock' | 'is_active'>[];
  lowStockThreshold: number;
};
