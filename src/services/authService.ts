import { api, delay, tokenStore } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import type { AccountRole, User } from "@/types";
import { DEMO_USER, DRIVERS } from "@/data/users";

export interface SignUpInput { name: string; email: string; password: string; phone?: string }
export interface AuthProviders { email: boolean; google: boolean; phone: boolean; passwordResetEmail: boolean }

export interface AuthService {
  signIn(email: string, password: string): Promise<User>;
  signUp(input: SignUpInput): Promise<User>;
  signOut(): Promise<void>;
  getCurrentUser(): User | null;
  /** Restore a real session after a page refresh (HttpOnly cookie). No-op in demo mode. */
  restoreSession(): Promise<User | null>;
  /** Which sign-in methods the backend actually has configured. */
  getProviders(): Promise<AuthProviders>;
  requestPasswordReset(email: string): Promise<string>;
  resetPassword(token: string, password: string): Promise<User>;
  /** Google sign-in via a verified ID token. Rejects when not configured. */
  loginWithGoogleToken(idToken: string): Promise<User>;
  /** Demo identities — always local, never sent to the backend. */
  signInDemo(which: "passenger" | "driver"): Promise<User>;
}

/** Thrown for auth methods that are not configured on the backend. */
export class AuthPendingError extends Error {
  constructor(method: string) { super(`${method} is not configured on the server yet.`); this.name = "AuthPendingError"; }
}

export const login = (email: string, password: string) => authService.signIn(email, password);
export const signup = (input: SignUpInput) => authService.signUp(input);
export const logout = () => authService.signOut();

const current = () => useDemo.getState().user;

/** Demo identities stay in the local demo store in EVERY mode — they are
 * clearly labelled samples and are never real MongoDB users. */
async function signInDemoLocal(which: "passenger" | "driver"): Promise<User> {
  await delay(500);
  const profile = which === "driver" ? DRIVERS[0] : DEMO_USER;
  useDemo.getState().signIn({ ...profile, demo: true });
  const user = useDemo.getState().user;
  if (!user) throw new Error("Unable to start the demo session.");
  return user;
}

/** Map a backend MongoDB user document to the frontend User shape. */
export function mapBackendUser(doc: Record<string, unknown>): User {
  return {
    id: String(doc._id ?? doc.id),
    name: String(doc.name ?? ""),
    email: String(doc.email ?? ""),
    role: (doc.role === "driver" || doc.role === "admin" ? doc.role : "passenger") as AccountRole,
    phone: (doc.phone as string) || undefined,
    avatar: (doc.avatar as string) || "",
    bio: (doc.bio as string) || undefined,
    verified: (doc.verified as User["verified"]) ?? { email: false, phone: false, id: false },
    rating: typeof doc.rating === "number" ? doc.rating : 0,
    ratingCount: typeof doc.ratingCount === "number" ? doc.ratingCount : 0,
    reviews: [],
    tripsCompleted: typeof doc.tripsCompleted === "number" ? doc.tripsCompleted : 0,
    memberSince: doc.createdAt ? String(doc.createdAt).slice(0, 4) : "2026",
    demo: false,
  };
}

/** True when the locally stored session belongs to a demo identity. */
export function isDemoSession(user: User | null): boolean {
  return Boolean(user?.demo);
}

/** Thrown when real sign-in is requested but no backend is connected. */
export class BackendNotConnectedError extends Error {
  constructor() {
    super("Sign-in server is not connected. Set VITE_API_BASE_URL and VITE_USE_MOCK=false, start the RAAHI server, then restart the app.");
    this.name = "BackendNotConnectedError";
  }
}

/** Demo mode: email/password are NEVER accepted without the real server —
 * there is no local credential check, so nothing can be "verified" here. */
const mock: AuthService = {
  async signIn() { throw new BackendNotConnectedError(); },
  async signUp() { throw new BackendNotConnectedError(); },
  async signOut() {
    tokenStore.set(null);
    useDemo.getState().signOut();
  },
  getCurrentUser: current,
  async restoreSession() { return current(); },
  async getProviders() { return { email: true, google: false, phone: false, passwordResetEmail: false }; },
  async requestPasswordReset() { throw new AuthPendingError("Password reset email"); },
  async resetPassword() { throw new AuthPendingError("Password reset"); },
  async loginWithGoogleToken() { throw new AuthPendingError("Google sign-in"); },
  signInDemo: signInDemoLocal,
};

interface AuthResponse { success: boolean; message: string; user: Record<string, unknown> }

/** REAL authentication against the Express + MongoDB backend.
 * Sessions live in an HttpOnly cookie (credentials: "include" in api.ts);
 * no token is stored in localStorage. */
const http: AuthService = {
  async signIn(email, password) {
    const r = await api<AuthResponse>("/auth/login", { method: "POST", json: { email, password } });
    const user = mapBackendUser(r.user);
    useDemo.getState().signIn(user);
    return user;
  },
  async signUp({ name, email, password, phone }) {
    const r = await api<AuthResponse>("/auth/register", { method: "POST", json: { name, email, password, phone } });
    const user = mapBackendUser(r.user);
    useDemo.getState().signIn(user);
    return user;
  },
  async signOut() {
    try { await api("/auth/logout", { method: "POST" }); }
    finally { tokenStore.set(null); useDemo.getState().signOut(); }
  },
  getCurrentUser: current,
  async restoreSession() {
    try {
      const r = await api<AuthResponse>("/auth/me");
      const user = mapBackendUser(r.user);
      useDemo.getState().signIn(user);
      return user;
    } catch {
      // No/expired/invalid real session: clear ANY stored identity. In real
      // mode a local (or demo) user can never stand in for a server session.
      if (useDemo.getState().user) useDemo.getState().signOut();
      return null;
    }
  },
  async getProviders() {
    try {
      const r = await api<{ providers: AuthProviders }>("/auth/providers");
      return r.providers;
    } catch {
      return { email: true, google: false, phone: false, passwordResetEmail: false };
    }
  },
  async requestPasswordReset(email) {
    const r = await api<{ message: string }>("/auth/forgot-password", { method: "POST", json: { email } });
    return r.message;
  },
  async resetPassword(token, password) {
    const r = await api<AuthResponse>("/auth/reset-password", { method: "POST", json: { token, password } });
    const user = mapBackendUser(r.user);
    useDemo.getState().signIn(user);
    return user;
  },
  async loginWithGoogleToken(idToken) {
    const r = await api<AuthResponse>("/auth/google", { method: "POST", json: { idToken } });
    const user = mapBackendUser(r.user);
    useDemo.getState().signIn(user);
    return user;
  },
  async signInDemo() { throw new Error("Demo accounts are not available when real sign-in is enabled."); },
};

/** Demo accounts are a local development aid only — never in production builds or real mode. */
export const demoLoginAvailable = config.useMock && import.meta.env.DEV;

export const authService: AuthService = config.useMock ? mock : http;
