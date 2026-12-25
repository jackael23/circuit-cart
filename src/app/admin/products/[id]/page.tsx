import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteProduct } from "@/components/admin/delete-product";
import { ProductForm } from "@/components/admin/product-form";
import { ProductPhotos } from "@/components/admin/product-photos";
import { HiddenBadge } from "@/components/admin/ui";
import { requireAdminPage } from "@/lib/admin/server";
import { getAdminProduct, listCategories } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit product · Admin" };

export default async function EditProduct({ params, searchParams }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  await requireAdminPage(`/admin/products/${id}`);
  const db = await createClient();
  const [product, categories, sp] = await Promise.all([getAdminProduct(db, id), listCategories(db), searchParams]);
  if (!product) notFound();

  return (
    <>
      <Link href="/admin/products" className="text-sm text-muted hover:text-ink">
        ← Products
      </Link>
      <div className="mb-6 mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-display text-3xl font-bold tracking-tight">{product.name}</h1>
        {product.is_active ? (
          <Link href={`/products/${product.slug}`} className="text-sm font-medium underline">
            See it in the shop
          </Link>
        ) : (
          <HiddenBadge />
        )}
      </div>
      {sp.created && (
        <p role="status" className="mb-6 rounded-2xl bg-volt/40 p-4 text-sm ring-1 ring-ink">
          Product added. You can add photos now.
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <ProductForm product={product} categories={categories} />
        <div className="flex flex-col gap-6">
          <ProductPhotos productId={product.id} name={product.name} images={product.images} />
          <DeleteProduct productId={product.id} name={product.name} isActive={product.is_active} />
        </div>
      </div>
    </>
  );
}
