import Link from "next/link";
import type { OrderStatus } from "@/types/db";

const manila = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

export function formatDate(iso: string): string {
  return manila.format(new Date(iso));
}

/** Short order number, the first part of the id. */
export function orderNumber(id: string): string {
  return `#${id.slice(0, 8).toUpperCase()}`;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Not paid yet",
  paid: "Paid, to ship",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const STATUS_STYLE: Record<OrderStatus, string> = {
  pending: "bg-paper text-muted ring-line",
  paid: "bg-volt text-ink ring-ink",
  shipped: "bg-[#dff1ff] text-ink ring-line",
  delivered: "bg-[#e2f6ea] text-ink ring-line",
  cancelled: "bg-paper text-sale ring-line",
};

const BADGE = "inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1";

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`${BADGE} ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function StockIssueBadge() {
  return <span className={`${BADGE} bg-sale text-white ring-sale`}>Stock problem</span>;
}

export function HiddenBadge() {
  return <span className={`${BADGE} bg-paper text-muted ring-line`}>Hidden</span>;
}

export function Tabs({ items, label }: { items: { href: string; label: string; active: boolean }[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={t.active ? "page" : undefined}
          className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink aria-[current=page]:bg-ink aria-[current=page]:text-paper"
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Pager({ page, pageCount, href }: { page: number; pageCount: number; href: (page: number) => string }) {
  if (pageCount <= 1) return null;
  const link = "rounded-full bg-card px-4 py-2 font-medium ring-1 ring-line hover:ring-ink";
  return (
    <nav aria-label="Pages" className="mt-6 flex items-center justify-center gap-4 text-sm">
      {page > 1 && (
        <Link href={href(page - 1)} className={link}>
          Previous
        </Link>
      )}
      <span className="text-muted">
        Page {page} of {pageCount}
      </span>
      {page < pageCount && (
        <Link href={href(page + 1)} className={link}>
          Next
        </Link>
      )}
    </nav>
  );
}
