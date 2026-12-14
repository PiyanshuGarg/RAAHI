import { api } from "@/lib/api";
import { config } from "@/lib/config";
import { signalNotificationsChanged } from "@/services/notificationService";

/** Ratings are ONLY ever real: there are no demo or mock reviews. */
export class RatingsNotConnectedError extends Error {
  constructor() { super("Ratings need the RAAHI server. Connect it to see and leave real reviews."); this.name = "RatingsNotConnectedError"; }
}
const ensureReal = () => { if (config.useMock) throw new RatingsNotConnectedError(); };

export interface RatingSummary { count: number; average: number | null; distribution: Record<1 | 2 | 3 | 4 | 5, number> }
export interface Review {
  id: string; rating: number; comment: string; reviewerName: string; reviewerAvatar: string;
  ride: { id: string; from?: string; to?: string; date?: string }; revieweeId: string; createdAt: string; mine: boolean; bookingId?: string;
}
export interface ReviewPage { ratings: Review[]; page: number; limit: number; total: number; hasMore: boolean }
export interface AdminReview extends Review {
  status: "visible" | "hidden"; reportCount: number; bookingId: string;
  reviewer: { id: string; name: string; email: string } | null; reviewee: { id: string; name: string; email: string } | null;
  moderation: { action: "hidden" | "restored"; reason: string; at: string }[];
}
export const MAX_COMMENT = 1000;
export type ReviewSort = "newest" | "highest" | "lowest";

const id = (s: string) => encodeURIComponent(s);

export const ratingService = {
  async submit(bookingId: string, rating: number, comment: string) {
    ensureReal();
    const body = await api<{ rating: Review; summary: RatingSummary }>("/ratings", { method: "POST", json: { bookingId, rating, comment: comment.trim() || undefined } });
    signalNotificationsChanged();
    return body;
  },
  async forBooking(bookingId: string) { ensureReal(); return api<{ rating: Review | null; eligible: boolean }>(`/ratings/booking/${id(bookingId)}`); },
  async summary(driverId: string) { ensureReal(); return (await api<{ summary: RatingSummary }>(`/ratings/driver/${id(driverId)}/summary`)).summary; },
  async driverReviews(driverId: string, page = 1, sort: ReviewSort = "newest", limit = 5) {
    ensureReal();
    return api<ReviewPage>(`/ratings/driver/${id(driverId)}?page=${page}&limit=${limit}&sort=${sort}`);
  },
  async report(ratingId: string, reason: string) { ensureReal(); await api(`/ratings/${id(ratingId)}/report`, { method: "POST", json: { reason } }); },
  // Admin moderation — every call is re-authorized by requireAdmin on the server.
  async adminList(q: { page?: number; q?: string; status?: string }) {
    ensureReal();
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v));
    return api<{ items: AdminReview[]; page: number; limit: number; total: number }>(`/admin/reviews?${p}`);
  },
  async moderate(ratingId: string, action: "hide" | "restore", reason: string) {
    ensureReal();
    return (await api<{ review: AdminReview }>(`/admin/reviews/${id(ratingId)}/${action}`, { method: "PATCH", json: { reason } })).review;
  },
};

/** "4.8 ★ (26 reviews)" text; null average → no stars at all. */
export function ratingLabel(average: number | null | undefined, count: number | null | undefined) {
  if (!count || average == null) return null;
  return `${average.toFixed(1)} ★ (${count} review${count === 1 ? "" : "s"})`;
}
