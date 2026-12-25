"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { signIn, signUp } from "@/app/actions/auth";
import { mergeGuestCart } from "@/app/actions/cart";
import { syncGuestCart } from "@/lib/cart/guest";
import type { AuthFieldErrors } from "@/lib/auth/core";

function Field({
  name,
  label,
  type = "text",
  autoComplete,
  error,
}: {
  name: keyof AuthFieldErrors;
  label: string;
  type?: string;
  autoComplete: string;
  error?: string;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        required={name !== "fullName"}
        aria-invalid={Boolean(error)}
        className="h-11 rounded-xl bg-paper px-3 ring-1 ring-line focus:ring-ink focus:outline-none aria-[invalid=true]:ring-sale"
      />
      {error && <span className="text-xs text-sale">{error}</span>}
    </label>
  );
}

export function AuthForm({ mode, next, disabled }: { mode: "login" | "signup"; next: string; disabled: boolean }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(mode === "login" ? signIn : signUp, null);
  const needsConfirm = state?.ok && "needsEmailConfirmation" in state.data && state.data.needsEmailConfirmation;

  useEffect(() => {
    if (!state?.ok || needsConfirm) return;
    (async () => {
      await syncGuestCart(mergeGuestCart); // guest cart → account
      router.replace(state.data.next);
      router.refresh();
    })();
  }, [state, needsConfirm, router]);

  if (needsConfirm) {
    return <p className="rounded-2xl bg-volt/40 p-4 text-sm ring-1 ring-ink">{state.message ?? "Check your email to confirm your account."}</p>;
  }

  const errors = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <fieldset disabled={disabled || pending} className="flex flex-col gap-4 disabled:opacity-60">
        {mode === "signup" && <Field name="fullName" label="Full name" autoComplete="name" error={errors?.fullName} />}
        <Field name="email" label="Email" type="email" autoComplete="email" error={errors?.email} />
        <Field name="password" label="Password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} error={errors?.password} />
        {mode === "signup" && (
          <Field name="confirmPassword" label="Confirm password" type="password" autoComplete="new-password" error={errors?.confirmPassword} />
        )}
        {state && !state.ok && (
          <p role="alert" className="text-sm font-medium text-sale">
            {state.message}
          </p>
        )}
        <button className="h-12 rounded-full bg-ink font-display font-semibold text-volt hover:bg-ink/85">
          {pending ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
        </button>
      </fieldset>
      <p className="text-center text-sm text-muted">
        {mode === "login" ? "New here? " : "Already have an account? "}
        <Link
          href={`/login?${new URLSearchParams({ ...(mode === "login" ? { mode: "signup" } : {}), next }).toString()}`}
          className="font-medium text-ink underline"
        >
          {mode === "login" ? "Create an account" : "Log in"}
        </Link>
      </p>
    </form>
  );
}
