"use client";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useTransition, type ReactNode } from "react";
import { createProduct, updateProduct } from "@/app/actions/admin";
import type { Category, Product } from "@/types/db";

const INPUT = "w-full rounded-xl bg-paper px-3 ring-1 ring-line focus:outline-none focus:ring-ink aria-[invalid=true]:ring-sale";

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {error ? <span className="text-xs font-medium text-sale">{error}</span> : hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

const pesos = (cents: number | null | undefined) => (cents === null || cents === undefined ? "" : (cents / 100).toFixed(2).replace(/\.00$/, ""));

export function ProductForm({ product, categories }: { product?: Product; categories: Category[] }) {
  const router = useRouter();
  const [state, formAction] = useActionState(product ? updateProduct.bind(null, product.id) : createProduct, null);
  const [pending, startTransition] = useTransition();
  const errors = state && !state.ok ? state.fieldErrors : undefined;
  const newId = !product && state?.ok ? state.data.id : null;

  useEffect(() => {
    if (newId) router.replace(`/admin/products/${newId}?created=1`);
  }, [newId, router]);

  return (
    <form
      // Not <form action>: React would empty the fields after a failed save.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
      className="rounded-3xl bg-card p-5 ring-1 ring-line sm:p-6"
    >
      {product && <input type="hidden" name="updatedAt" value={product.updated_at} />}
      <fieldset disabled={pending || newId !== null} className="flex flex-col gap-5 disabled:opacity-60">
        <Field label="Name" error={errors?.name}>
          <input name="name" defaultValue={product?.name} required maxLength={140} aria-invalid={Boolean(errors?.name)} className={`${INPUT} h-11`} />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Brand" error={errors?.brand}>
            <input name="brand" defaultValue={product?.brand} required maxLength={60} aria-invalid={Boolean(errors?.brand)} className={`${INPUT} h-11`} />
          </Field>
          <Field label="Category" error={errors?.categoryId}>
            <select name="categoryId" defaultValue={product?.category_id ?? ""} required aria-invalid={Boolean(errors?.categoryId)} className={`${INPUT} h-11`}>
              <option value="" disabled>
                Choose a category
              </option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Price (₱)" error={errors?.price}>
            <input name="price" inputMode="decimal" defaultValue={pesos(product?.price_cents)} required aria-invalid={Boolean(errors?.price)} className={`${INPUT} h-11 tabular-nums`} />
          </Field>
          <Field label="Old price (₱)" hint="Only when on sale" error={errors?.compareAt}>
            <input name="compareAt" inputMode="decimal" defaultValue={pesos(product?.compare_at_cents)} aria-invalid={Boolean(errors?.compareAt)} className={`${INPUT} h-11 tabular-nums`} />
          </Field>
          <Field label="Stock" error={errors?.stock}>
            <input name="stock" inputMode="numeric" defaultValue={product?.stock ?? 0} required aria-invalid={Boolean(errors?.stock)} className={`${INPUT} h-11 tabular-nums`} />
          </Field>
        </div>
        <Field label="Description" error={errors?.description}>
          <textarea name="description" rows={4} maxLength={4000} defaultValue={product?.description} aria-invalid={Boolean(errors?.description)} className={`${INPUT} py-2.5`} />
        </Field>
        <Field label="Specs" hint="One per line, like Battery: 8 h" error={errors?.specs}>
          <textarea
            name="specs"
            rows={5}
            defaultValue={Object.entries(product?.specs ?? {})
              .map(([k, v]) => `${k}: ${v}`)
              .join("\n")}
            aria-invalid={Boolean(errors?.specs)}
            className={`${INPUT} py-2.5`}
          />
        </Field>
        <Field label="Page address" hint="Leave empty to make it from the name" error={errors?.slug}>
          <input name="slug" defaultValue={product?.slug} maxLength={80} aria-invalid={Boolean(errors?.slug)} className={`${INPUT} h-11`} />
        </Field>
        <div className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <label className="flex items-center gap-2.5 font-medium">
            <input type="checkbox" name="isActive" defaultChecked={product?.is_active ?? true} className="h-5 w-5 accent-ink" />
            Show in shop
          </label>
          <label className="flex items-center gap-2.5 font-medium">
            <input type="checkbox" name="isFeatured" defaultChecked={product?.is_featured ?? false} className="h-5 w-5 accent-ink" />
            Feature on home page
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <button className="h-12 rounded-full bg-ink px-8 font-display font-semibold text-volt hover:bg-ink/85">
            {pending ? "Saving…" : product ? "Save changes" : "Add product"}
          </button>
          {state && !pending && (
            <p role={state.ok ? "status" : "alert"} className={`text-sm font-medium ${state.ok ? "" : "text-sale"}`}>
              {state.message}
            </p>
          )}
        </div>
      </fieldset>
    </form>
  );
}
