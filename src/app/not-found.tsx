import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-lg flex-1 flex-col items-center justify-center px-4 py-24 text-center">
      <p className="font-display text-7xl font-bold">404</p>
      <h1 className="mt-2 font-display text-2xl font-semibold">That page isn’t on the shelf.</h1>
      <Link href="/products" className="mt-6 rounded-full bg-ink px-6 py-3 font-medium text-paper">
        Browse gadgets
      </Link>
    </main>
  );
}
