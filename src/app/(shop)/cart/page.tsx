import type { Metadata } from "next";
import { CartClient } from "@/components/cart-client";
import { getSignedInUser, isDemoMode } from "@/lib/shop/store";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage({ searchParams }: PageProps<"/cart">) {
  const sp = await searchParams;
  const user = await getSignedInUser();
  let initial = null;
  if (user) {
    const { loadCart } = await import("@/lib/cart/server");
    initial = await loadCart();
  }
  const notice = sp.checkout === "cancelled" ? "Checkout was cancelled. Your cart is still here." : undefined;

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Your cart</h1>
      <CartClient mode={user ? "account" : "guest"} initial={initial} checkoutEnabled={!isDemoMode()} notice={notice} />
    </div>
  );
}
