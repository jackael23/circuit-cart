import type { Metadata } from "next";
import Link from "next/link";
import { formatDate, orderNumber, Pager, StatusBadge, StockIssueBadge, Tabs } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/server";
import { isOrderStatus } from "@/lib/admin/validate";
import { formatPeso } from "@/lib/money";
import { getCustomerNames, listAllOrders } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import type { OrderStatus } from "@/types/db";

export const metadata: Metadata = { title: "Orders · Admin" };

const TABS: { status?: OrderStatus; label: string }[] = [
  { label: "All" },
  { status: "paid", label: "To ship" },
  { status: "shipped", label: "Shipped" },
  { status: "delivered", label: "Delivered" },
  { status: "pending", label: "Not paid" },
  { status: "cancelled", label: "Cancelled" },
];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminOrders({ searchParams }: PageProps<"/admin/orders">) {
  await requireAdminPage("/admin/orders");
  const sp = await searchParams;
  const wanted = one(sp.status);
  const status = isOrderStatus(wanted) ? wanted : undefined;
  const db = await createClient();
  const res = await listAllOrders(db, { status, page: Number(one(sp.page)) });
  const names = await getCustomerNames(db, res.items.map((o) => o.user_id));

  const href = (s?: OrderStatus, page = 1) => {
    const params = new URLSearchParams();
    if (s) params.set("status", s);
    if (page > 1) params.set("page", String(page));
    const q = params.toString();
    return `/admin/orders${q ? `?${q}` : ""}`;
  };

  return (
    <>
      <h1 className="mb-6 font-display text-3xl font-bold tracking-tight">Orders</h1>
      <Tabs label="Order status" items={TABS.map((t) => ({ href: href(t.status), label: t.label, active: t.status === status }))} />
      {res.items.length === 0 ? (
        <p className="mt-6 rounded-3xl bg-card p-8 text-center text-muted ring-1 ring-line">
          {status ? "No orders with this status." : "No orders yet. They show up here when a customer checks out."}
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-3xl bg-card ring-1 ring-line">
          {res.items.map((o) => (
            <li key={o.id}>
              <Link href={`/admin/orders/${o.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 hover:bg-paper">
                <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                  <span className="block font-medium">{names.get(o.user_id) ?? "Customer"}</span>
                  <span className="text-sm text-muted">
                    {orderNumber(o.id)} · {formatDate(o.created_at)}
                  </span>
                </span>
                <span className="flex gap-2">
                  {o.stock_issue && <StockIssueBadge />}
                  <StatusBadge status={o.status} />
                </span>
                <span className="ml-auto text-right sm:ml-0 sm:w-28 font-display font-semibold tabular-nums">{formatPeso(o.total_cents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={res.page} pageCount={res.pageCount} href={(n) => href(status, n)} />
    </>
  );
}
