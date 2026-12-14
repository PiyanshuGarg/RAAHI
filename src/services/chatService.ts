import { api } from "@/lib/api";
import { config } from "@/lib/config";

export interface ChatParty { id: string; name: string; avatar: string }
export interface Conversation {
  id: string;
  bookingId: string;
  bookingStatus: string | null;
  bookingReference: string | null;
  rideId: string;
  ride: { origin: string; destination: string; date: string; departure: string; status: string } | null;
  myRole: "passenger" | "driver";
  passenger: ChatParty | null;
  driver: ChatParty | null;
  lastMessage: { text: string; senderId: string; mine: boolean; at: string } | null;
  unreadCount: number;
  otherLastReadAt: string | null;
  canSend: boolean;
  updatedAt: string;
}
export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  mine?: boolean;
  text: string;
  clientId: string | null;
  createdAt: string;
  /** Client-only: optimistic message still waiting for the server. */
  pending?: boolean;
  failed?: boolean;
}
export interface MessagePage { conversation: Conversation; messages: ChatMessage[]; hasMore: boolean; nextBefore: string | null }

export const MAX_MESSAGE_LENGTH = 2000;
/** Chat only exists on the real backend; demo mode never invents conversations. */
export const chatAvailable = () => !config.useMock;
/** Bookings whose chat can be opened (completed = read-only history). */
export const chatEligible = (status: string) => status === "confirmed" || status === "completed";

const id = (v: string) => encodeURIComponent(v);

export const chatService = {
  list: () => api<{ conversations: Conversation[]; unreadCount: number }>("/conversations"),
  unreadCount: async () => (await api<{ unreadCount: number }>("/conversations/unread-count")).unreadCount,
  openForBooking: async (bookingId: string) => (await api<{ conversation: Conversation }>("/conversations", { method: "POST", json: { bookingId } })).conversation,
  get: async (conversationId: string) => (await api<{ conversation: Conversation }>(`/conversations/${id(conversationId)}`)).conversation,
  messages: (conversationId: string, before?: string | null) =>
    api<MessagePage>(`/conversations/${id(conversationId)}/messages?limit=30${before ? `&before=${id(before)}` : ""}`),
  send: async (conversationId: string, text: string, clientId: string) =>
    (await api<{ message: ChatMessage }>(`/conversations/${id(conversationId)}/messages`, { method: "POST", json: { text, clientId } })).message,
  markRead: (conversationId: string) => api<{ readAt: string }>(`/conversations/${id(conversationId)}/read`, { method: "PATCH" }),
  report: (conversationId: string, reason: string) => api<{ reported: boolean; alreadyReported?: boolean }>(`/conversations/${id(conversationId)}/report`, { method: "POST", json: { reason } }),
};

export function newClientId() {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return rand.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
}

/** Insert or replace by id/clientId, keeping chronological order. */
export function mergeMessages(list: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const out = [...list];
  for (const m of incoming) {
    const i = out.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
    if (i >= 0) out[i] = { ...out[i], ...m, pending: false, failed: false };
    else out.push(m);
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export const otherParty = (c: Conversation) => (c.myRole === "driver" ? c.passenger : c.driver);

export interface AdminChatReport {
  id: string; conversationId: string; reason: string; status: "open" | "resolved"; createdAt: string;
  reporter: { id: string; name: string } | null; passenger: { id: string; name: string } | null; driver: { id: string; name: string } | null;
  route: string | null; date: string | null;
}
export const adminChatService = {
  list: (q: { page?: number; status?: string }) => {
    const p = new URLSearchParams();
    if (q.page) p.set("page", String(q.page));
    if (q.status) p.set("status", q.status);
    return api<{ items: AdminChatReport[]; page: number; limit: number; total: number }>(`/admin/conversation-reports?${p}`);
  },
  review: (reportId: string, reason: string) =>
    api<{ messages: ChatMessage[]; passengerId: string; driverId: string; truncated: boolean }>(`/admin/conversation-reports/${id(reportId)}/review`, { method: "POST", json: { reason } }),
  resolve: (reportId: string, reason: string) => api(`/admin/conversation-reports/${id(reportId)}/resolve`, { method: "PATCH", json: { reason } }),
};
