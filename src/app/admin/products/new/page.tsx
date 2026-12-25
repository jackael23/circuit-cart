import type { Metadata } from "next";
import Link from "next/link";
import { ProductForm } from "@/components/admin/product-form";
import { requireAdminPage } from "@/lib/admin/server";
import { listCategories } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Add product · Admin" };

export default async function NewProduct() {
  await requireAdminPage("/admin/products/new");
  const categories = await listCategories(await createClient());
  return (
    <div className="max-w-3xl">
      <Link href="/admin/products" className="text-sm text-muted hover:text-ink">
        ← Products
      </Link>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight">Add product</h1>
      <p className="mb-6 mt-1 text-muted">You can add photos after saving.</p>
      <ProductForm categories={categories} />
    </div>
  );
}
