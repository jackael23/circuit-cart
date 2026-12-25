"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addGuestItem } from "@/lib/cart/guest";
import { addToCart } from "@/app/actions/cart";

/** Guest: saves to localStorage. Signed in: server action (stock is checked on the server). */
export function AddToCart({ productId, stock, signedIn }: { productId: string; stock: number; signedIn: boolean }) {
  const router = useRouter();
  const [qty, setQty] = useState(1);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const max = Math.max(1, Math.min(stock, 99));

  if (stock < 1) {
    return <p className="rounded-2xl bg-card px-4 py-3 text-sm font-medium text-sale ring-1 ring-line">Out of stock for now.</p>;
  }

  function add() {
    setMessage(null);
    startTransition(async () => {
      if (!signedIn) {
        addGuestItem(productId, qty);
        setMessage({ ok: true, text: "Added to your cart." });
        return;
      }
      const res = await addToCart(productId, qty);
      if (res.ok) {
        setMessage({ ok: true, text: res.message ?? "Added to your cart." });
        router.refresh(); // header count
      } else if (res.code === "login_required") {
        router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
      } else {
        setMessage({ ok: false, text: res.message });
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="flex items-center rounded-full bg-card ring-1 ring-line">
          <button type="button" className="h-11 w-11 rounded-full text-lg disabled:opacity-30" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Less">
            −
          </button>
          <span className="w-8 text-center font-medium tabular-nums" aria-live="polite">{qty}</span>
          <button type="button" className="h-11 w-11 rounded-full text-lg disabled:opacity-30" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="More">
            +
          </button>
        </div>
        <button
          type="button"
          onClick={add}
          disabled={pending}
          className="h-11 flex-1 rounded-full bg-volt px-6 font-display font-semibold text-ink ring-1 ring-ink transition hover:bg-ink hover:text-volt disabled:opacity-60"
        >
          {pending ? "Adding…" : "Add to cart"}
        </button>
      </div>
      {message && (
        <p role="status" className={`text-sm ${message.ok ? "text-volt-deep" : "text-sale"}`}>
          {message.text}{" "}
          {message.ok && (
            <a href="/cart" className="font-medium text-ink underline">
              View cart
            </a>
          )}
        </p>
      )}
    </div>
  );
}
