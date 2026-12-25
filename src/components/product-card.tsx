import Link from "next/link";
import type { Product } from "@/types/db";
import { discountPercent } from "@/lib/money";
import { ProductArt } from "./product-art";
import { Price, StockNote } from "./price";

export function ProductCard({ product, categorySlug }: { product: Product; categorySlug: string }) {
  const off = discountPercent(product.price_cents, product.compare_at_cents);
  return (
    <Link
      href={`/products/${product.slug}`}
      className="group flex flex-col gap-3 rounded-3xl bg-card p-3 ring-1 ring-line transition hover:-translate-y-0.5 hover:ring-ink"
    >
      <div className="relative">
        <ProductArt categorySlug={categorySlug} label={product.name} src={product.images[0]} />
        {off !== null && (
          <span className="absolute left-3 top-3 rounded-full bg-ink px-2.5 py-1 text-xs font-semibold text-volt">Sale −{off}%</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-1 pb-1">
        <span className="text-xs uppercase tracking-wider text-muted">{product.brand}</span>
        <span className="font-medium leading-snug group-hover:underline">{product.name}</span>
        <div className="mt-auto flex flex-col gap-1 pt-2">
          <Price cents={product.price_cents} compareAt={product.compare_at_cents} />
          <StockNote stock={product.stock} />
        </div>
      </div>
    </Link>
  );
}
