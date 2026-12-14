import { api } from "@/lib/api";

export type NotificationType =
  | "booking_requested" | "booking_request_received" | "booking_confirmed"
  | "booking_rejected" | "booking_cancelled" | "ride_cancelled"
  | "verification_submitted" | "verification_resubmitted" | "verification_approved" | "verification_rejected"
  | "ride_completed" | "review_received" | "message_received"
  | "payment_success" | "payment_failed" | "cash_selected" | "cash_collected" | "refund_initiated" | "refund_completed" | "refund_failed"
  | "trip_started" | "trip_completed" | "location_sharing_started" | "sos_triggered" | "sos_cancelled";

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  bookingId: string | null;
  rideId: string | null;
  verificationId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPage {
  notifications: AppNotification[];
  unreadCount: number;
  hasMore: boolean;
}

/** Real backend only — demo mode has no notification source, so none are invented. */
export const notificationService = {
  list: (limit = 15) => api<NotificationPage>(`/notifications?limit=${limit}`),
  unreadCount: async () => (await api<{ unreadCount: number }>("/notifications/unread-count")).unreadCount,
  markRead: (id: string) => api<{ notification: AppNotification; unreadCount: number }>(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" }),
  markAllRead: () => api<{ unreadCount: number }>("/notifications/read-all", { method: "PATCH" }),
};

/** Fired after booking/ride actions so the bell refreshes immediately. */
export const NOTIFICATIONS_CHANGED = "raahi:notifications-changed";
export const signalNotificationsChanged = () => {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
};
