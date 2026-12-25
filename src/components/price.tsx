import { discountPercent, formatPeso } from "@/lib/money";

export function Price({ cents, compareAt, size = "md" }: { cents: number; compareAt: number | null; size?: "md" | "lg" }) {
  const off = discountPercent(cents, compareAt);
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <span className={`font-display font-semibold tabular-nums ${size === "lg" ? "text-3xl" : "text-base"}`}>{formatPeso(cents)}</span>
      {off !== null && compareAt !== null && (
        <>
          <span className="text-sm text-muted line-through tabular-nums">{formatPeso(compareAt)}</span>
          <span className="text-xs font-semibold text-sale">−{off}%</span>
        </>
      )}
    </div>
  );
}

export function StockNote({ stock }: { stock: number }) {
  if (stock < 1) return <span className="text-xs font-medium text-sale">Out of stock</span>;
  if (stock <= 5) return <span className="text-xs font-medium text-volt-deep">Only {stock} left</span>;
  return <span className="text-xs text-muted">In stock</span>;
}
