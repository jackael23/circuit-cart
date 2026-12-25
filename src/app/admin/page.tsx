import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/admin/ui";
import { loadAdminDashboard } from "@/lib/admin/server";
import { formatPeso } from "@/lib/money";
import type { OrderStatus } from "@/types/db";

export const metadata: Metadata = { title: "Admin" };

const STATUSES: OrderStatus[] = ["pending", "paid", "shipped", "delivered", "cancelled"];

function Stat({ label, value, note, href }: { label: string; value: string; note: string; href?: string }) {
  const body = (
    <>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight">{value}</p>
      <p className="mt-1 text-sm text-muted">{note}</p>
    </>
  );
  const box = "block rounded-3xl bg-card p-5 ring-1 ring-line";
  return href ? (
    <Link href={href} className={`${box} hover:ring-ink`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

const orders = (n: number) => `${n} ${n === 1 ? "order" : "orders"}`;

export default async function AdminHome() {
  const d = await loadAdminDashboard();
  const best = Math.max(1, ...d.salesByDay.map((s) => s.revenueCents));

  return (
    <>
      <h1 className="font-display text-3xl font-bold tracking-tight">Dashboard</h1>

      {d.stockIssues > 0 && (
        <p className="mt-5 rounded-2xl bg-card p-4 text-sm font-medium text-sale ring-1 ring-sale">
          {orders(d.stockIssues)} paid for something that ran out of stock.{" "}
          <Link href="/admin/orders?status=paid" className="underline">
            Check paid orders
          </Link>
        </p>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Stat label="Sales today" value={formatPeso(d.today.revenueCents)} note={orders(d.today.orders)} />
        <Stat label={`Sales, last ${d.lastDays.days} days`} value={formatPeso(d.lastDays.revenueCents)} note={orders(d.lastDays.orders)} />
        <Stat label="To ship" value={String(d.toShip)} note="Paid orders waiting" href="/admin/orders?status=paid" />
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
        <section aria-labelledby="by-day" className="rounded-3xl bg-card p-5 ring-1 ring-line">
          <h2 id="by-day" className="font-display text-lg font-semibold">
            Sales by day
          </h2>
          <ul className="mt-4 flex flex-col gap-2.5 text-sm">
            {d.salesByDay.map((s) => (
              <li key={s.day} className="grid grid-cols-[4rem_1fr_7rem] items-center gap-3">
                <span className="text-muted">
                  {new Date(`${s.day}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" })}
                </span>
                <span className="h-3 rounded-full bg-paper">
                  <span className="block h-3 rounded-full bg-volt-deep" style={{ width: `${(s.revenueCents / best) * 100}%` }} />
                </span>
                <span className="text-right tabular-nums">{formatPeso(s.revenueCents)}</span>
              </li>
            ))}
          </ul>
          <h2 className="mt-7 font-display text-lg font-semibold">Orders by status</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {STATUSES.map((s) => (
              <li key={s}>
                <Link href={`/admin/orders?status=${s}`} className="flex items-center justify-between py-2.5 hover:underline">
                  <StatusBadge status={s} />
                  <span className="tabular-nums">{d.statusCounts[s]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="low" className="rounded-3xl bg-card p-5 ring-1 ring-line">
          <h2 id="low" className="font-display text-lg font-semibold">
            Low stock ({d.lowStockThreshold} or fewer)
          </h2>
          {d.lowStock.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing is running low.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line text-sm">
              {d.lowStock.map((p) => (
                <li key={p.id}>
                  <Link href={`/admin/products/${p.id}`} className="flex items-center justify-between gap-4 py-2.5 hover:underline">
                    <span>
                      {p.name}
                      {!p.is_active && <span className="text-muted"> (hidden)</span>}
                    </span>
                    <span className={`shrink-0 tabular-nums ${p.stock === 0 ? "font-semibold text-sale" : ""}`}>
                      {p.stock === 0 ? "Out of stock" : `${p.stock} left`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
