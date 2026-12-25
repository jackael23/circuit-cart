import type { Metadata } from "next";
import Link from "next/link";
import { HiddenBadge, Pager, Tabs } from "@/components/admin/ui";
import { ProductArt } from "@/components/product-art";
import { LOW_STOCK_THRESHOLD } from "@/lib/admin/orders";
import { requireAdminPage } from "@/lib/admin/server";
import { formatPeso } from "@/lib/money";
import { listAdminProducts, type AdminProductView } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Products · Admin" };

const VIEWS: { view: AdminProductView; label: string }[] = [
  { view: "all", label: "All" },
  { view: "active", label: "In shop" },
  { view: "hidden", label: "Hidden" },
  { view: "low", label: "Low stock" },
];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminProducts({ searchParams }: PageProps<"/admin/products">) {
  await requireAdminPage("/admin/products");
  const sp = await searchParams;
  const q = one(sp.q)?.trim().slice(0, 100) ?? "";
  const view = VIEWS.find((v) => v.view === one(sp.view))?.view ?? "all";
  const res = await listAdminProducts(await createClient(), { q, view, page: Number(one(sp.page)), lowStockThreshold: LOW_STOCK_THRESHOLD });

  const href = (v: AdminProductView, page = 1) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (v !== "all") params.set("view", v);
    if (page > 1) params.set("page", String(page));
    const s = params.toString();
    return `/admin/products${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl font-bold tracking-tight">Products</h1>
        <Link href="/admin/products/new" className="rounded-full bg-ink px-5 py-2.5 font-display font-semibold text-volt hover:bg-ink/85">
          Add product
        </Link>
      </div>

      {sp.deleted && (
        <p role="status" className="mt-5 rounded-2xl bg-volt/40 p-4 text-sm ring-1 ring-ink">
          Product deleted.
        </p>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Tabs label="Show" items={VIEWS.map((v) => ({ href: href(v.view), label: v.label, active: v.view === view }))} />
        <form action="/admin/products" role="search" className="w-full sm:ml-auto sm:w-72">
          {view !== "all" && <input type="hidden" name="view" value={view} />}
          <input
            name="q"
            type="search"
            defaultValue={q}
            aria-label="Search products"
            placeholder="Search products"
            className="h-10 w-full rounded-full bg-card px-4 text-sm ring-1 ring-line placeholder:text-muted focus:outline-none focus:ring-ink"
          />
        </form>
      </div>

      {res.items.length === 0 ? (
        <p className="mt-6 rounded-3xl bg-card p-8 text-center text-muted ring-1 ring-line">No products here.</p>
      ) : (
        <ul className="mt-6 divide-y divide-line overflow-hidden rounded-3xl bg-card ring-1 ring-line">
          {res.items.map((p) => (
            <li key={p.id}>
              <Link href={`/admin/products/${p.id}`} className="flex items-center gap-4 p-3 hover:bg-paper sm:px-5">
                <span className="w-14 shrink-0">
                  <ProductArt categorySlug={p.category.slug} label="" src={p.images[0]} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{p.name}</span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">
                    {p.brand} · {p.category.name}
                    {!p.is_active && <HiddenBadge />}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-display font-semibold tabular-nums">{formatPeso(p.price_cents)}</span>
                  <span className={`text-sm tabular-nums ${p.stock === 0 ? "font-medium text-sale" : "text-muted"}`}>
                    {p.stock === 0 ? "Out of stock" : `${p.stock} in stock`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={res.page} pageCount={res.pageCount} href={(n) => href(view, n)} />
    </>
  );
}
