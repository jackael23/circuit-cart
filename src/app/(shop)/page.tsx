import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { ProductArt } from "@/components/product-art";
import { getCategories, getFeatured } from "@/lib/shop/store";

export default async function HomePage() {
  const [featured, categories] = await Promise.all([getFeatured(8), getCategories()]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <section className="circuit-grid relative mt-6 overflow-hidden rounded-[2rem] bg-volt px-6 py-14 ring-1 ring-ink sm:px-12 sm:py-20">
        <p className="font-display text-sm font-semibold uppercase tracking-[0.2em]">Gadgets · Shipped nationwide</p>
        <h1 className="mt-4 max-w-2xl font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">
          Small gear that makes the whole day run smoother.
        </h1>
        <p className="mt-5 max-w-xl text-base sm:text-lg">
          Earbuds, fast chargers, smartwatches and smart-home picks, with real stock counts and prices in pesos.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/products" className="rounded-full bg-ink px-6 py-3 font-display font-semibold text-volt hover:bg-ink/85">
            Shop all gadgets
          </Link>
          <Link href="/products?sort=price-asc" className="rounded-full bg-paper px-6 py-3 font-display font-semibold ring-1 ring-ink hover:bg-card">
            Under budget first
          </Link>
        </div>
      </section>

      <section className="mt-16" aria-labelledby="cats">
        <h2 id="cats" className="font-display text-2xl font-bold tracking-tight">
          Shop by category
        </h2>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((c) => (
            <Link key={c.id} href={`/products?category=${c.slug}`} className="group flex flex-col gap-2 rounded-3xl bg-card p-2 ring-1 ring-line hover:ring-ink">
              <ProductArt categorySlug={c.slug} label={c.name} />
              <span className="px-2 pb-1 text-sm font-medium group-hover:underline">{c.name}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-16" aria-labelledby="featured">
        <div className="flex items-end justify-between gap-4">
          <h2 id="featured" className="font-display text-2xl font-bold tracking-tight">
            Featured this week
          </h2>
          <Link href="/products" className="text-sm font-medium underline">
            See all
          </Link>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {featured.map((p) => (
            <ProductCard key={p.id} product={p} categorySlug={p.category.slug} />
          ))}
        </div>
      </section>
    </div>
  );
}
