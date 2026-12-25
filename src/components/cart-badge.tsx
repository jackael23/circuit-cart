"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import { GUEST_CART_EVENT, guestCartCount } from "@/lib/cart/guest";

function subscribe(onChange: () => void) {
  window.addEventListener(GUEST_CART_EVENT, onChange);
  window.addEventListener("storage", onChange); // other tabs
  return () => {
    window.removeEventListener(GUEST_CART_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Header cart link. Signed in: count comes from the server. Guest: from localStorage. */
export function CartBadge({ accountCount }: { accountCount: number | null }) {
  const guestCount = useSyncExternalStore(subscribe, () => guestCartCount(), () => 0);
  const count = accountCount ?? guestCount;
  return (
    <Link
      href="/cart"
      className="relative inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/85"
      aria-label={`Cart, ${count} item${count === 1 ? "" : "s"}`}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <path d="M3 4h2l2.4 11h11L21 7H6.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="9" cy="19.5" r="1.3" />
        <circle cx="17" cy="19.5" r="1.3" />
      </svg>
      Cart
      <span className="min-w-5 rounded-full bg-volt px-1.5 text-center text-xs font-semibold tabular-nums text-ink">{count}</span>
    </Link>
  );
}
