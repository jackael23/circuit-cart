import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Circuit Cart: gadgets, delivered", template: "%s · Circuit Cart" },
  description: "Gadget shop demo: audio, chargers, wearables, smart home. Portfolio project (Next.js + Supabase + Stripe test mode).",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
