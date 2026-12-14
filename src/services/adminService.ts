import { api } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import { mapBackendUser } from "@/services/authService";
import type { User } from "@/types";

/** Admin data is ONLY ever real: there is no demo/mock admin. Every call is
 * re-authorized by the backend (requireAdmin); the UI guard is cosmetic. */
export class AdminNotConnectedError extends Error {
  constructor() {
    super("The admin portal needs the RAAHI server. Set VITE_API_BASE_URL and VITE_USE_MOCK=false, then restart the app.");
    this.name = "AdminNotConnectedError";
  }
}
const ensureReal = () => { if (config.useMock) throw new AdminNotConnectedError(); };

export interface AdminStats {
  totalUsers: number; passengers: number; drivers: number; admins: number;
  totalRides: number; scheduledRides: number; totalBookings: number; pendingBookings: number;
  verifications: { available: boolean; pending: number | null; approved: number | null; rejected: number | null };
}
export interface Paged<T> { items: T[]; page: number; limit: number; total: number }
export interface PersonRef { id: string; name: string; email: string }
export interface AdminUser {
  id: string; name: string; email: string; phone: string | null; role: "passenger" | "driver" | "admin";
  verified: { email: boolean; phone: boolean; id: boolean };
  vehicle: { make?: string; model?: string; plate?: string } | null; createdAt: string;
}
export interface AdminRide {
  id: string; driver: PersonRef | null; from: string; to: string; date: string; departure: string;
  pricePerSeat: number; seatsTotal: number; seatsAvailable: number; status: string; createdAt: string;
}
export interface AdminBooking {
  id: string; reference: string; passenger: PersonRef | null; driver: PersonRef | null;
  ride: { id: string; from: string; to: string; date: string; departure: string } | null;
  seats: number; total: number; status: string; paymentStatus: string; createdAt: string;
}
export interface ListQuery { page?: number; q?: string; role?: string; status?: string }

function qs(query: ListQuery) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const adminService = {
  async signIn(email: string, password: string): Promise<User> {
    ensureReal();
    const r = await api<{ user: Record<string, unknown> }>("/auth/admin/login", { method: "POST", json: { email, password } });
    const user = mapBackendUser(r.user);
    if (user.role !== "admin") throw new Error("Invalid admin credentials.");
    useDemo.getState().signIn(user);
    return user;
  },
  async stats(): Promise<AdminStats> { ensureReal(); return (await api<{ stats: AdminStats }>("/admin/stats")).stats; },
  async users(q: ListQuery): Promise<Paged<AdminUser>> { ensureReal(); return api(`/admin/users${qs(q)}`); },
  async rides(q: ListQuery): Promise<Paged<AdminRide>> { ensureReal(); return api(`/admin/rides${qs(q)}`); },
  async bookings(q: ListQuery): Promise<Paged<AdminBooking>> { ensureReal(); return api(`/admin/bookings${qs(q)}`); },
};
