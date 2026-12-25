import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderActions } from "@/components/admin/order-actions";
import { formatDate, orderNumber, StatusBadge, StockIssueBadge } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/server";
import { formatPeso } from "@/lib/money";
import { getCustomerNames, getOrder, nextStatuses } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/db";

export const metadata: Metadata = { title: "Order · Admin" };

/** Address lines as saved by the Stripe webhook (src/lib/stripe-webhook.ts). */
function addressLines(address: Json | null): string[] {
  if (!address || typeof address !== "object" || Array.isArray(address)) return [];
  const get = (k: string) => (typeof address[k] === "string" ? address[k].trim() : "");
  return [
    get("name"),
    get("phone"),
    get("line1"),
    get("line2"),
    [get("city"), get("state"), get("postal_code")].filter(Boolean).join(", "),
    get("country"),
  ].filter(Boolean);
}

export default async function AdminOrder({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  await requireAdminPage(`/admin/orders/${id}`);
  const db = await createClient();
  const order = await getOrder(db, id);
  if (!order) notFound();
  const name = (await getCustomerNames(db, [order.user_id])).get(order.user_id) ?? "Customer";
  const address = addressLines(order.shipping_address);
  const box = "rounded-3xl bg-card p-5 ring-1 ring-line";

  return (
    <>
      <Link href="/admin/orders" className="text-sm text-muted hover:text-ink">
        ← Orders
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-bold tracking-tight">Order {orderNumber(order.id)}</h1>
        <StatusBadge status={order.status} />
        {order.stock_issue && <StockIssueBadge />}
      </div>
      <p className="mt-1 text-muted">
        {name} · ordered {formatDate(order.created_at)}
        {order.paid_at && ` · paid ${formatDate(order.paid_at)}`}
      </p>
      {order.stock_issue && (
        <p className="mt-5 rounded-2xl bg-card p-4 text-sm font-medium text-sale ring-1 ring-sale">
          An item ran out of stock while this customer was paying. Check your stock before you ship.
        </p>
      )}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <section aria-labelledby="items" className={box}>
          <h2 id="items" className="font-display text-lg font-semibold">
            Items
          </h2>
          <ul className="mt-2 divide-y divide-line">
            {order.items.map((i) => (
              <li key={i.id} className="flex items-baseline justify-between gap-4 py-3">
                <span>
                  {i.product_id ? (
                    <Link href={`/admin/products/${i.product_id}`} className="font-medium hover:underline">
                      {i.product_name}
                    </Link>
                  ) : (
                    <span className="font-medium">{i.product_name}</span>
                  )}
                  <span className="block text-sm text-muted tabular-nums">
                    {i.qty} × {formatPeso(i.unit_price_cents)}
                  </span>
                </span>
                <span className="font-display font-semibold tabular-nums">{formatPeso(i.qty * i.unit_price_cents)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-2 flex flex-col gap-2 border-t border-line pt-4 text-sm tabular-nums">
            <div className="flex justify-between">
              <dt className="text-muted">Subtotal</dt>
              <dd>{formatPeso(order.subtotal_cents)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Shipping</dt>
              <dd>{formatPeso(order.shipping_cents)}</dd>
            </div>
            <div className="flex justify-between text-base font-semibold">
              <dt>Total</dt>
              <dd className="font-display">{formatPeso(order.total_cents)}</dd>
            </div>
          </dl>
        </section>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="next" className={box}>
            <h2 id="next" className="mb-3 font-display text-lg font-semibold">
              Next step
            </h2>
            <OrderActions orderId={order.id} status={order.status} next={nextStatuses(order.status)} />
          </section>
          <section aria-labelledby="ship-to" className={box}>
            <h2 id="ship-to" className="font-display text-lg font-semibold">
              Ship to
            </h2>
            {address.length > 0 ? (
              <address className="mt-2 text-sm not-italic leading-relaxed">
                {address.map((line, i) => (
                  <span key={i} className="block">
                    {line}
                  </span>
                ))}
              </address>
            ) : (
              <p className="mt-2 text-sm text-muted">No address yet. It is saved when the customer pays.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
