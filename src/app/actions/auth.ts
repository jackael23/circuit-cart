'use server';
/**
 * Login / sign up / logout server actions (M3). Supabase Auth, email + password.
 * The session lives in cookies (@supabase/ssr); src/proxy.ts keeps it fresh.
 *
 * Mira (UI), login page `src/app/(shop)/login/page.tsx` + a Client Component form:
 *
 *   const [state, formAction, pending] = useActionState(signIn, null);
 *   <form action={formAction}>
 *     <input name="email" type="email" autoComplete="email" />
 *     <input name="password" type="password" autoComplete="current-password" />
 *     <input type="hidden" name="next" value={searchParams.next ?? '/'} />   // e.g. /cart, /admin
 *   state?.ok === false → state.message, state.fieldErrors?.email / ?.password
 *
 *   // when state?.ok (useEffect):
 *   await syncGuestCart(mergeGuestCart);   // guest cart → account (src/lib/cart/guest.ts)
 *   router.replace(state.data.next); router.refresh();
 *
 * Sign up: same, with useActionState(signUp, null) and fields fullName, email, password,
 * confirmPassword, next. If state.data.needsEmailConfirmation → show state.message
 * ("Check your email..."); otherwise do the same as after login.
 *
 * Logout: <form action={signOut}><button>Log out</button></form>
 * (the guest cart in localStorage is already empty after login, so nothing to clear).
 *
 * The `next` value is checked on the server: only paths on this site are allowed.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { signInCore, signOutCore, signUpCore, type AuthResult } from '../../lib/auth/core';
import { createAuthApi } from '../../lib/auth/server';
import { siteUrl } from '../../lib/env';

type FormState = AuthResult<unknown> | null;

export async function signIn(_prev: FormState, formData: FormData): Promise<AuthResult<{ next: string }>> {
  const res = await signInCore(await createAuthApi(), formData);
  if (res.ok) revalidatePath('/', 'layout'); // header shows the account, not "Log in"
  return res;
}

export async function signUp(
  _prev: FormState,
  formData: FormData,
): Promise<AuthResult<{ next: string; needsEmailConfirmation: boolean }>> {
  const res = await signUpCore(await createAuthApi(), formData, siteUrl());
  if (res.ok && !res.data.needsEmailConfirmation) revalidatePath('/', 'layout');
  return res;
}

export async function signOut(): Promise<never> {
  await signOutCore(await createAuthApi());
  revalidatePath('/', 'layout');
  redirect('/');
}
