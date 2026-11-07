import { api, delay, tokenStore } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import type { AccountRole, User } from "@/types";
import { DEMO_USER, DRIVERS } from "@/data/users";

export interface SignUpInput { name: string; email: string; password: string; role: AccountRole }
export interface AuthService {
  signIn(email: string, password: string): Promise<User>;
  signUp(input: SignUpInput): Promise<User>;
  signOut(): Promise<void>;
  getCurrentUser(): User | null;
  /** Pending backend integration — rejects with AuthPendingError until connected. */
  loginWithGoogle(): Promise<User>;
  /** Pending backend integration — real OTP delivery/verification not connected. */
  loginWithPhone(phone: string, otp: string): Promise<User>;
}

/** Thrown for auth methods that need the real backend (Google OAuth, phone OTP). */
export class AuthPendingError extends Error {
  constructor(method: string) { super(`${method} will be available after backend/auth integration.`); this.name = "AuthPendingError"; }
}

/** Friendly aliases matching the future backend naming. */
export const login = (email: string, password: string) => authService.signIn(email, password);
export const signup = (input: SignUpInput) => authService.signUp(input);
export const logout = () => authService.signOut();

const pendingGoogle = async (): Promise<User> => { throw new AuthPendingError("Google sign-in"); };
const pendingPhone = async (): Promise<User> => { throw new AuthPendingError("Phone sign-in"); };
const current = () => useDemo.getState().user;

/** DEMO ONLY: accepts any credentials and stores a local profile. Not secure authentication. */
const mock: AuthService = {
  async signIn(email) {
    await delay(600);
    const key = email.trim().toLowerCase();
    const account = useDemo.getState().accounts[key]?.user ?? [DEMO_USER, ...DRIVERS].find((u) => u.email.toLowerCase() === key);
    useDemo.getState().signIn({ email: key, role: account?.role ?? "passenger" });
    const user = useDemo.getState().user;
    if (!user) throw new Error("Unable to start the demo session.");
    return user;
  },
  async signUp({ name, email, role }) {
    await delay(700);
    useDemo.getState().signIn({ name, email, role, verified: { email: false, phone: false, id: false }, memberSince: "2026" });
    const user = useDemo.getState().user;
    if (!user) throw new Error("Unable to start the demo session.");
    return user;
  },
  async signOut() {
    tokenStore.set(null);
    useDemo.getState().signOut();
  },
  getCurrentUser: current,
  loginWithGoogle: pendingGoogle,
  loginWithPhone: pendingPhone,
};


const http: AuthService = {
  async signIn(email, password) {
    const r = await api<{ token: string; user: User }>("/auth/login", { method: "POST", json: { email, password } });
    tokenStore.set(r.token);
    useDemo.getState().signIn(r.user);
    return r.user;
  },
  async signUp(input) {
    const r = await api<{ token: string; user: User }>("/auth/register", { method: "POST", json: input });
    tokenStore.set(r.token);
    useDemo.getState().signIn(r.user);
    return r.user;
  },
  async signOut() {
    try { await api("/auth/logout", { method: "POST" }); }
    finally { tokenStore.set(null); useDemo.getState().signOut(); }
  },
  getCurrentUser: current,
  loginWithGoogle: pendingGoogle,
  loginWithPhone: pendingPhone,
};

export const authService: AuthService = config.useMock ? mock : http;
