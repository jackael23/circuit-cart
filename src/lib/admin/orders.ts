/**
 * Admin: order status (paid → shipped → delivered, or cancel) and the dashboard numbers.
 * The allowed steps are also enforced in the database (migration ..._admin.sql), so the
 * REST API cannot skip them either.
 */
import type { OrderStatus } from '../../types/db';
import { nextStatuses } from '../queries';
import { runAdmin, type AdminDeps } from './run';
import { AdminError, type ActionResult, type AdminDashboard } from './types';
import { isOrderStatus, isUuid } from './validate';

export const LOW_STOCK_THRESHOLD = 5;

export function updateOrderStatusCore(
  deps: AdminDeps,
  orderId: unknown,
  from: unknown,
  to: unknown,
): Promise<ActionResult<{ id: string; status: OrderStatus }>> {
  return runAdmin(deps, async () => {
    if (!isUuid(orderId)) throw new AdminError('not_found', 'Order not found.');
    if (!isOrderStatus(from) || !isOrderStatus(to)) throw new AdminError('invalid_status', 'Unknown order status.');
    if (!nextStatuses(from).includes(to)) throw new AdminError('invalid_status', `Cannot change an order from ${from} to ${to}.`);
    // Paid orders come only from the Stripe webhook (it also lowers the stock).
    if (to === 'paid') throw new AdminError('invalid_status', 'Orders are marked paid by the payment system only.');

    const result = await deps.repo.setOrderStatus(orderId.toLowerCase(), from, to);
    if (result === 'conflict') {
      throw new AdminError('conflict', 'This order was changed by someone else (or the payment just arrived). Refresh and try again.');
    }
    deps.revalidate?.('orders');
    const message =
      to === 'cancelled' && from === 'paid'
        ? 'Order cancelled and its items were put back in stock. Refund the payment in the Stripe dashboard (test mode).'
        : `Order marked ${to}.`;
    return { data: { id: orderId.toLowerCase(), status: to }, message };
  });
}

const ALL_STATUSES: OrderStatus[] = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'];

/** Numbers for /admin: sales today and for the last `days` days, orders by status, low stock. */
export function getAdminDashboardCore(
  deps: AdminDeps,
  opts: { days?: number; lowStockThreshold?: number; lowStockLimit?: number } = {},
): Promise<ActionResult<AdminDashboard>> {
  return runAdmin(deps, async () => {
    const days = Math.min(90, Math.max(1, Math.floor(opts.days ?? 7)));
    const threshold = Math.min(1000, Math.max(0, Math.floor(opts.lowStockThreshold ?? LOW_STOCK_THRESHOLD)));
    const limit = Math.min(100, Math.max(1, Math.floor(opts.lowStockLimit ?? 20)));

    const [sales, counts, lowStock] = await Promise.all([
      deps.repo.salesByDay(days),
      deps.repo.orderCounts(),
      deps.repo.lowStock(threshold, limit),
    ]);

    const statusCounts = Object.fromEntries(ALL_STATUSES.map((s) => [s, 0])) as Record<OrderStatus, number>;
    let stockIssues = 0;
    for (const c of counts) {
      statusCounts[c.status] = c.orders;
      if (c.status === 'paid') stockIssues += c.stockIssues; // shipped/cancelled ones were already handled
    }

    const today = sales.at(-1) ?? { orders: 0, revenueCents: 0 };
    return {
      data: {
        salesByDay: sales,
        today: { orders: today.orders, revenueCents: today.revenueCents },
        lastDays: {
          days,
          orders: sales.reduce((n, d) => n + d.orders, 0),
          revenueCents: sales.reduce((n, d) => n + d.revenueCents, 0),
        },
        statusCounts,
        toShip: statusCounts.paid,
        stockIssues,
        lowStock,
        lowStockThreshold: threshold,
      },
    };
  });
}
