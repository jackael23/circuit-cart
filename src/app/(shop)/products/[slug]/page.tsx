import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/add-to-cart";
import { ProductArt } from "@/components/product-art";
import { ProductCard } from "@/components/product-card";
import { Price, StockNote } from "@/components/price";
import { getProductPage, getSignedInUser } from "@/lib/shop/store";

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const page = await getProductPage((await params).slug);
  return page ? { title: page.product.name, description: page.product.description ?? undefined } : {};
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const [page, user] = await Promise.all([getProductPage(slug), getSignedInUser()]);
  if (!page) notFound();
  const { product, related } = page;
  const specs = Object.entries(product.specs);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted">
        <Link href="/products" className="hover:text-ink">
          Shop
        </Link>{" "}
        /{" "}
        <Link href={`/products?category=${product.category.slug}`} className="hover:text-ink">
          {product.category.name}
        </Link>
      </nav>

      <div className="mt-4 grid gap-8 md:grid-cols-2 md:gap-12">
        <div className="rounded-[2rem] bg-card p-3 ring-1 ring-line">
          <ProductArt categorySlug={product.category.slug} label={product.name} size="lg" src={product.images[0]} />
          {product.images.length > 1 && (
            <ul className="mt-3 grid grid-cols-4 gap-3">
              {product.images.slice(1).map((url, i) => (
                <li key={url}>
                  <ProductArt categorySlug={product.category.slug} label={`${product.name}, photo ${i + 2}`} src={url} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-5">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted">{product.brand}</p>
            <h1 className="mt-1 font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl">{product.name}</h1>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Price cents={product.price_cents} compareAt={product.compare_at_cents} size="lg" />
            <StockNote stock={product.stock} />
          </div>
          {product.description && <p className="text-base leading-relaxed">{product.description}</p>}
          <AddToCart productId={product.id} stock={product.stock} signedIn={Boolean(user)} />

          {specs.length > 0 && (
            <section aria-labelledby="specs" className="rounded-3xl bg-card p-5 ring-1 ring-line">
              <h2 id="specs" className="font-display text-lg font-semibold">
                Specs
              </h2>
              <dl className="mt-3 divide-y divide-line text-sm">
                {specs.map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4 py-2.5">
                    <dt className="text-muted">{k}</dt>
                    <dd className="font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <section className="mt-16" aria-labelledby="related">
          <h2 id="related" className="font-display text-2xl font-bold tracking-tight">
            You may also like
          </h2>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} categorySlug={product.category.slug} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
