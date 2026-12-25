"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import type { CartLineView, CartView } from "@/types/db";
import { GUEST_CART_EVENT, readGuestCart, removeGuestItem, setGuestQty } from "@/lib/cart/guest";
import { removeFromCart, updateCartItem } from "@/app/actions/cart";
import { startCheckout } from "@/app/actions/checkout";
import { guestCartView } from "@/app/actions/shop";
import { formatPeso } from "@/lib/money";

type Props = {
  mode: "guest" | "account";
  initial: CartView | null;
  checkoutEnabled: boolean;
  notice?: string;
};

const STATUS_TEXT: Record<CartLineView["status"], string | null> = {
  ok: null,
  low_stock: "Not enough stock for this quantity. Lower it to check out.",
  out_of_stock: "Out of stock. Remove it to check out.",
  unavailable: "No longer sold. Remove it to check out.",
};

export function CartClient({ mode, initial, checkoutEnabled, notice }: Props) {
  const router = useRouter();
  const [view, setView] = useState<CartView | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reloadGuest = useCallback(() => {
    startTransition(async () => setView(await guestCartView(readGuestCart())));
  }, []);

  useEffect(() => {
    if (mode !== "guest") return;
    reloadGuest();
    window.addEventListener(GUEST_CART_EVENT, reloadGuest);
    return () => window.removeEventListener(GUEST_CART_EVENT, reloadGuest);
  }, [mode, reloadGuest]);

  function changeQty(line: CartLineView, qty: number) {
    setError(null);
    if (mode === "guest") {
      if (qty < 1) removeGuestItem(line.productId);
      else setGuestQty(line.productId, qty);
      return; // GUEST_CART_EVENT reloads the view
    }
    startTransition(async () => {
      const res = qty < 1 ? await removeFromCart(line.productId) : await updateCartItem(line.productId, qty);
      if (res.ok) {
        setView(res.data);
        router.refresh();
      } else setError(res.message);
    });
  }

  function checkout() {
    if (!view) return;
    setError(null);
    if (mode === "guest") {
      router.push("/login?next=/cart");
      return;
    }
    startTransition(async () => {
      const res = await startCheckout(view.checkoutLines);
      if (res.ok) window.location.assign(res.url);
      else if (res.code === "login_required") router.push("/login?next=/cart");
      else setError(res.message);
    });
  }

  if (view === null) {
    return <p className="mt-10 text-muted">Loading your cart…</p>;
  }

  if (view.lines.length === 0) {
    return (
      <div className="mt-8 rounded-3xl bg-card p-10 text-center ring-1 ring-line">
        {notice && <p className="mb-4 text-sm text-muted">{notice}</p>}
        <p className="font-display text-xl font-semibold">Your cart is empty.</p>
        <Link href="/products" className="mt-5 inline-block rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper">
          Browse gadgets
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_340px]">
      <ul className="flex flex-col gap-3" aria-busy={pending}>
        {view.lines.map((line) => {
          const p = line.product;
          const max = p ? Math.max(1, Math.min(p.stock || 1, 99)) : 1;
          const warn = STATUS_TEXT[line.status];
          return (
            <li key={line.productId} className="flex gap-4 rounded-3xl bg-card p-4 ring-1 ring-line">
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="text-xs uppercase tracking-wider text-muted">{p?.brand ?? "Item"}</span>
                {p ? (
                  <Link href={`/products/${p.slug}`} className="font-medium hover:underline">
                    {p.name}
                  </Link>
                ) : (
                  <span className="font-medium text-muted">Unavailable product</span>
                )}
                {p && <span className="text-sm text-muted tabular-nums">{formatPeso(p.price_cents)} each</span>}
                {warn && <span className="text-sm font-medium text-sale">{warn}</span>}
              </div>
              <div className="flex flex-col items-end justify-between gap-3">
                <span className="font-display font-semibold tabular-nums">{line.status === "ok" ? formatPeso(line.lineTotalCents) : "—"}</span>
                <div className="flex items-center gap-2">
                  {p && (
                    <label className="sr-only" htmlFor={`qty-${line.productId}`}>
                      Quantity for {p.name}
                    </label>
                  )}
                  {p && (
                    <select
                      id={`qty-${line.productId}`}
                      value={line.qty}
                      disabled={pending}
                      onChange={(e) => changeQty(line, Number(e.target.value))}
                      className="h-9 rounded-full bg-paper px-3 text-sm ring-1 ring-line"
                    >
                      {Array.from({ length: Math.max(max, line.qty) }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  )}
                  <button type="button" onClick={() => changeQty(line, 0)} disabled={pending} className="text-sm text-muted underline hover:text-ink">
                    Remove
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <aside className="h-fit rounded-3xl bg-card p-5 ring-1 ring-line lg:sticky lg:top-32">
        <h2 className="font-display text-lg font-semibold">Order summary</h2>
        <dl className="mt-4 flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted">Items</dt>
            <dd className="tabular-nums">{view.itemCount}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">Shipping</dt>
            <dd>At checkout</dd>
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-3 text-base">
            <dt className="font-medium">Subtotal</dt>
            <dd className="font-display font-semibold tabular-nums">{formatPeso(view.subtotalCents)}</dd>
          </div>
        </dl>
        {notice && <p className="mt-4 rounded-xl bg-paper p-3 text-sm">{notice}</p>}
        {error && (
          <p role="alert" className="mt-4 text-sm font-medium text-sale">
            {error}
          </p>
        )}
        <button
          type="button"
          onClick={checkout}
          disabled={!checkoutEnabled || pending || view.hasProblems || view.checkoutLines.length === 0}
          className="mt-5 h-12 w-full rounded-full bg-volt font-display font-semibold ring-1 ring-ink transition hover:bg-ink hover:text-volt disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-volt disabled:hover:text-ink"
        >
          {mode === "guest" && checkoutEnabled ? "Log in to check out" : pending ? "Please wait…" : "Checkout"}
        </button>
        <p className="mt-3 text-xs text-muted">
          {checkoutEnabled ? "Payments run in Stripe test mode. Use card 4242 4242 4242 4242." : "Checkout is off in demo mode (no Stripe keys yet)."}
        </p>
      </aside>
    </div>
  );
}
