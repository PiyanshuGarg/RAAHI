import { useDemo } from "@/store/demoStore";
import type { AccountRole, User } from "@/types";

/**
 * DEMO auth adapter — UI testing only.
 *
 * These helpers read the local demo session (zustand + localStorage). They are
 * NOT secure authentication: anyone can edit localStorage. When the Express +
 * MongoDB backend is connected, replace this module's internals with calls to
 * the real auth service (JWT/session validated server-side) and keep the same
 * function signatures so callers don't change.
 *
 * The backend MUST independently validate every protected booking, publishing,
 * dashboard and role-specific request. Never trust a role supplied only by the
 * frontend, and never treat a frontend redirect as proof of authentication.
 */

export const isAuthenticated = (): boolean => useDemo.getState().user !== null;
export const currentUser = (): User | null => useDemo.getState().user;
export const userRole = (): AccountRole | null => useDemo.getState().user?.role ?? null;

export interface AuthCheck {
  ok: boolean;
  user: User | null;
  reason?: "unauthenticated" | "forbidden-role";
}

/** Check a session exists. */
export function requireAuth(): AuthCheck {
  const user = currentUser();
  return user ? { ok: true, user } : { ok: false, user: null, reason: "unauthenticated" };
}

/** Check a session exists AND has the required role. */
export function requireRole(role: AccountRole): AuthCheck {
  const user = currentUser();
  if (!user) return { ok: false, user: null, reason: "unauthenticated" };
  return user.role === role ? { ok: true, user } : { ok: false, user, reason: "forbidden-role" };
}

/** Login redirect search params shared by /login and /signup. */
export interface AuthRedirectSearch {
  redirect?: string;
  message?: string;
}

export const AUTH_MESSAGES = {
  booking: "Please log in or create an account to book your ride.",
  publish: "Create an account or log in to offer a ride on RAAHI.",
  dashboard: "Please log in to see your trips.",
  driver: "Create an account or log in to access the driver workspace.",
  profile: "Please log in to manage your profile.",
} as const;
