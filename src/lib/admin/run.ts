/**
 * Runs one admin step: role check first, then the work, then errors → ActionResult.
 * Nothing in `work` runs for a user who is not an admin.
 */
import { requireAdmin, type AdminAuth } from './auth';
import type { AdminRepo } from './repo';
import { AdminError, type ActionResult, type AdminUser } from './types';

export type AdminDeps = {
  auth: AdminAuth;
  repo: AdminRepo;
  /** Clears Next.js page caches after a change (revalidatePath in the real app). */
  revalidate?: (what: 'catalog' | 'orders') => void;
  newId?: () => string;
  log?: (msg: string, err?: unknown) => void;
};

export function logOf(deps: AdminDeps) {
  return deps.log ?? ((msg: string, err?: unknown) => console.error(`[admin] ${msg}`, err ?? ''));
}

export async function runAdmin<T>(
  deps: AdminDeps,
  work: (user: AdminUser) => Promise<{ data: T; message?: string }>,
): Promise<ActionResult<T>> {
  try {
    const user = await requireAdmin(deps.auth);
    const { data, message } = await work(user);
    return message ? { ok: true, data, message } : { ok: true, data };
  } catch (err) {
    if (err instanceof AdminError) {
      if (err.code === 'server_error') logOf(deps)(err.message, err.cause);
      return err.fieldErrors
        ? { ok: false, code: err.code, message: err.message, fieldErrors: err.fieldErrors }
        : { ok: false, code: err.code, message: err.message };
    }
    logOf(deps)('unexpected error', err);
    return { ok: false, code: 'server_error', message: 'Something went wrong. Please try again.' };
  }
}
