import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { safeNextPath } from "@/lib/auth/core";
import { getSignedInUser, isDemoMode } from "@/lib/shop/store";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNextPath(sp.next, "/");
  if (await getSignedInUser()) redirect(next);
  const mode = sp.mode === "signup" ? "signup" : "login";
  const demo = isDemoMode();

  return (
    <div className="mx-auto max-w-md px-4 pt-12">
      <div className="rounded-[2rem] bg-card p-6 ring-1 ring-line sm:p-8">
        <h1 className="font-display text-3xl font-bold tracking-tight">{mode === "login" ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-1 text-sm text-muted">{mode === "login" ? "Log in to check out and see your orders." : "Save your cart and track your orders."}</p>
        {demo && (
          <p className="mt-4 rounded-xl bg-paper p-3 text-sm">
            Accounts are off in demo mode. They turn on once the Supabase keys are added to <code>.env.local</code>.
          </p>
        )}
        <div className="mt-6">
          <AuthForm key={mode} mode={mode} next={next} disabled={demo} />
        </div>
      </div>
    </div>
  );
}
