import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/product-card";
import { SortSelect } from "@/components/sort-select";
import { catalogHref, pageNumbers, resultRange, toggleBrand } from "@/lib/catalog";
import { formatPeso } from "@/lib/money";
import { getCatalogPage } from "@/lib/shop/store";

export const metadata: Metadata = { title: "All gadgets" };

const SORTS = [
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "name", label: "Name A–Z" },
] as const;

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const data = await getCatalogPage(await searchParams);
  if (data.unknownCategory) notFound();
  const { filters, result, categories, brands, priceRange, activeCategory } = data;
  const range = resultRange(result);
  const hasFilters = Boolean(filters.q || filters.brands?.length || filters.minPrice !== undefined || filters.maxPrice !== undefined || filters.inStockOnly);
  const title = filters.q ? `Results for “${filters.q}”` : (activeCategory?.name ?? "All gadgets");

  const chip = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-sm ring-1 ${active ? "bg-ink text-paper ring-ink" : "bg-card ring-line hover:ring-ink"}`;

  const filterPanel = (
    <>
          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Category</h2>
            <div className="flex flex-wrap gap-2 lg:flex-col lg:items-start">
              <Link href={catalogHref(filters, { category: undefined, brands: undefined })} className={chip(!filters.category)}>
                All
              </Link>
              {categories.map((c) => (
                <Link key={c.id} href={catalogHref(filters, { category: c.slug, brands: undefined })} className={chip(filters.category === c.slug)}>
                  {c.name}
                </Link>
              ))}
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Brand</h2>
            <ul className="flex flex-col gap-1.5">
              {brands.map((b) => {
                const on = filters.brands?.includes(b) ?? false;
                return (
                  <li key={b}>
                    <Link href={catalogHref(filters, { brands: toggleBrand(filters, b) })} className="flex items-center gap-2 text-sm hover:underline">
                      <span className={`grid h-4 w-4 place-items-center rounded ring-1 ${on ? "bg-ink ring-ink text-volt" : "bg-card ring-line"}`} aria-hidden>
                        {on && "✓"}
                      </span>
                      {b}
                      {on && <span className="sr-only">(selected)</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">Price (₱)</h2>
            <form action="/products" className="flex flex-col gap-2">
              {filters.q && <input type="hidden" name="q" value={filters.q} />}
              {filters.category && <input type="hidden" name="category" value={filters.category} />}
              {filters.brands?.length ? <input type="hidden" name="brand" value={filters.brands.join(",")} /> : null}
              {filters.inStockOnly && <input type="hidden" name="instock" value="1" />}
              {filters.sort && filters.sort !== "newest" && <input type="hidden" name="sort" value={filters.sort} />}
              <div className="flex items-center gap-2">
                <input
                  name="min"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  defaultValue={filters.minPrice}
                  placeholder={priceRange ? String(Math.floor(priceRange.minCents / 100)) : "Min"}
                  aria-label="Minimum price"
                  className="h-9 w-full rounded-lg bg-card px-2 text-sm ring-1 ring-line focus:ring-ink focus:outline-none"
                />
                <span className="text-muted">–</span>
                <input
                  name="max"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  defaultValue={filters.maxPrice}
                  placeholder={priceRange ? String(Math.ceil(priceRange.maxCents / 100)) : "Max"}
                  aria-label="Maximum price"
                  className="h-9 w-full rounded-lg bg-card px-2 text-sm ring-1 ring-line focus:ring-ink focus:outline-none"
                />
              </div>
              {priceRange && (
                <p className="text-xs text-muted">
                  {formatPeso(priceRange.minCents)} to {formatPeso(priceRange.maxCents)}
                </p>
              )}
              <button className="h-9 rounded-full bg-ink text-sm font-medium text-paper hover:bg-ink/85">Apply</button>
            </form>
          </section>

          <section className="flex flex-col items-start gap-3">
            <Link href={catalogHref(filters, { inStockOnly: !filters.inStockOnly })} className={chip(Boolean(filters.inStockOnly))}>
              In stock only
            </Link>
            {hasFilters && (
              <Link href={catalogHref({ category: filters.category, sort: filters.sort })} className="text-sm underline">
                Clear filters
              </Link>
            )}
          </section>
    </>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-1 text-sm text-muted" aria-live="polite">
            {range.total === 0 ? "No products found" : `Showing ${range.from}–${range.to} of ${range.total} products`}
          </p>
        </div>
        <SortSelect
          current={filters.sort ?? "newest"}
          options={SORTS.map((s) => ({ ...s, href: catalogHref(filters, { sort: s.value }) }))}
        />
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[240px_1fr]">
        <details className="group rounded-2xl bg-card ring-1 ring-line lg:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium">
            Filters{hasFilters ? " (on)" : ""}
            <span className="text-muted transition group-open:rotate-180" aria-hidden>
              ▾
            </span>
          </summary>
          <div className="flex flex-col gap-6 px-4 pb-4">{filterPanel}</div>
        </details>
        <aside className="hidden flex-col gap-6 lg:flex" aria-label="Filters">
          {filterPanel}
        </aside>

        <section aria-label="Products">
          {result.items.length === 0 ? (
            <div className="rounded-3xl bg-card p-10 text-center ring-1 ring-line">
              <p className="font-display text-xl font-semibold">Nothing matches those filters.</p>
              <p className="mt-2 text-sm text-muted">Try another word or clear a filter.</p>
              <Link href="/products" className="mt-5 inline-block rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper">
                See all gadgets
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
              {result.items.map((p) => (
                <ProductCard key={p.id} product={p} categorySlug={p.category.slug} />
              ))}
            </div>
          )}

          {result.pageCount > 1 && (
            <nav aria-label="Pages" className="mt-10 flex flex-wrap items-center justify-center gap-2">
              {result.page > 1 && (
                <Link href={catalogHref(filters, { page: result.page - 1 })} className={chip(false)} rel="prev">
                  ← Prev
                </Link>
              )}
              {pageNumbers(result.page, result.pageCount).map((n, i) =>
                n === "…" ? (
                  <span key={`gap-${i}`} className="px-1 text-muted">
                    …
                  </span>
                ) : (
                  <Link key={n} href={catalogHref(filters, { page: n })} className={chip(n === result.page)} aria-current={n === result.page ? "page" : undefined}>
                    {n}
                  </Link>
                ),
              )}
              {result.page < result.pageCount && (
                <Link href={catalogHref(filters, { page: result.page + 1 })} className={chip(false)} rel="next">
                  Next →
                </Link>
              )}
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
