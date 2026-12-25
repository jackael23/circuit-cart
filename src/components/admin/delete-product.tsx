"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteProduct, setProductActive } from "@/app/actions/admin";

export function DeleteProduct({ productId, name, isActive }: { productId: string; name: string; isActive: boolean }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<{ text: string; canHide: boolean } | null>(null);
  const [pending, startTransition] = useTransition();

  function remove() {
    setError(null);
    startTransition(async () => {
      const res = await deleteProduct(productId);
      if (res.ok) router.replace("/admin/products?deleted=1");
      else {
        setAsking(false);
        setError({ text: res.code === "has_orders" ? "This product has orders, so it cannot be deleted. Hide it from the shop instead." : res.message, canHide: res.code === "has_orders" });
      }
    });
  }

  function hide() {
    startTransition(async () => {
      const res = await setProductActive(productId, false);
      setError(res.ok ? null : { text: res.message, canHide: false });
    });
  }

  const quiet = "rounded-full px-4 py-2 font-medium ring-1 ring-line hover:ring-ink disabled:opacity-50";
  return (
    <section aria-labelledby="delete" className="rounded-3xl bg-card p-5 text-sm ring-1 ring-line">
      <h2 id="delete" className="font-display text-lg font-semibold">
        Delete product
      </h2>
      {asking ? (
        <>
          <p className="mt-2">Delete {name} and its photos? This cannot be undone.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={remove} disabled={pending} className="rounded-full bg-sale px-4 py-2 font-medium text-white disabled:opacity-50">
              {pending ? "Deleting…" : "Delete for good"}
            </button>
            <button type="button" onClick={() => setAsking(false)} disabled={pending} className={quiet}>
              Keep it
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => setAsking(true)} disabled={pending} className={`mt-3 text-sale ${quiet}`}>
          Delete…
        </button>
      )}
      {error && (
        <div role="alert" className="mt-3">
          <p className="font-medium text-sale">{error.text}</p>
          {error.canHide && isActive && (
            <button type="button" onClick={hide} disabled={pending} className={`mt-3 ${quiet}`}>
              Hide from shop
            </button>
          )}
        </div>
      )}
    </section>
  );
}
