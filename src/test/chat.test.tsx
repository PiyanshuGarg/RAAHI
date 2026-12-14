import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const svc = vi.hoisted(() => ({ messages: vi.fn(), send: vi.fn(), markRead: vi.fn(), report: vi.fn() }));
vi.mock("@/services/chatService", async (orig) => ({ ...(await orig<object>()), chatService: svc }));
vi.mock("@tanstack/react-router", () => ({ Link: ({ children, ...p }: { children: React.ReactNode }) => <a {...(p as object)}>{children}</a> }));

import { ChatThread, ConversationList } from "@/components/chat/ChatView";
import { chatEligible, mergeMessages, type ChatMessage, type Conversation } from "@/services/chatService";
import { socketOrigin } from "@/lib/realtime";

const conv = (over: Partial<Conversation> = {}): Conversation => ({
  id: "c1", bookingId: "b1", bookingStatus: "confirmed", bookingReference: "RAH-1", rideId: "r1",
  ride: { origin: "Chandigarh", destination: "Ludhiana", date: "2026-11-20", departure: "09:00", status: "scheduled" },
  myRole: "passenger", passenger: { id: "p1", name: "Alice", avatar: "" }, driver: { id: "d1", name: "Dev Driver", avatar: "" },
  lastMessage: { text: "See you at 9", senderId: "d1", mine: false, at: new Date().toISOString() },
  unreadCount: 2, otherLastReadAt: null, canSend: true, updatedAt: new Date().toISOString(), ...over,
});
const msg = (id: string, over: Partial<ChatMessage> = {}): ChatMessage => ({ id, conversationId: "c1", senderId: "p1", mine: true, text: `text ${id}`, clientId: null, createdAt: `2026-11-13T10:00:0${id.slice(-1)}.000Z`, ...over });
const thread = (c: Conversation) => render(
  <ChatThread conversation={c} socket={null} socketState="offline" incoming={null} readEvent={null} typing={false} reconnectSeq={0} onBack={() => {}} onActivity={() => {}} />,
);
afterEach(() => vi.clearAllMocks());

describe("chat helpers", () => {
  it("only confirmed and completed bookings can open chat", () => {
    expect(["pending", "confirmed", "rejected", "cancelled", "completed"].filter(chatEligible)).toEqual(["confirmed", "completed"]);
  });
  it("merges server echoes into optimistic messages by clientId without duplicates", () => {
    const optimistic = msg("local-x", { clientId: "x", pending: true, createdAt: "2026-11-13T10:00:05.000Z" });
    const merged = mergeMessages([msg("m1"), optimistic], [msg("m9", { clientId: "x", createdAt: "2026-11-13T10:00:05.000Z" }), msg("m9", { clientId: "x" })]);
    expect(merged.map((m) => m.id)).toEqual(["m1", "m9"]);
    expect(merged[1].pending).toBe(false);
  });
  it("connects sockets to the API server's origin", () => {
    expect(socketOrigin("http://localhost:4000/api")).toBe("http://localhost:4000");
  });
});

describe("conversation list", () => {
  it("shows the other participant, route, last message and unread badge", () => {
    render(<ConversationList items={[conv()]} onSelect={() => {}} />);
    expect(screen.getByText("Dev Driver")).toBeInTheDocument();
    expect(screen.getByText(/Driver · Chandigarh → Ludhiana/)).toBeInTheDocument();
    expect(screen.getByText("See you at 9")).toBeInTheDocument();
    expect(screen.getByLabelText("2 unread")).toHaveTextContent("2");
  });
});

describe("chat thread", () => {
  it("loads messages, marks read and sends with a client ID", async () => {
    svc.messages.mockResolvedValue({ conversation: conv(), messages: [msg("m1", { mine: false, senderId: "d1", text: "Hello Alice" })], hasMore: false, nextBefore: null });
    svc.markRead.mockResolvedValue({ readAt: "" });
    svc.send.mockImplementation(async (_c: string, text: string, clientId: string) => msg("m2", { text, clientId }));
    thread(conv());
    expect(await screen.findByText("Hello Alice")).toBeInTheDocument();
    await waitFor(() => expect(svc.markRead).toHaveBeenCalledWith("c1"));
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "  On my way " } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(svc.send).toHaveBeenCalledWith("c1", "On my way", expect.stringMatching(/^[A-Za-z0-9_-]{1,64}$/)));
    expect(await screen.findByText("On my way")).toBeInTheDocument();
  });

  it("keeps a failed message with a retry option", async () => {
    svc.messages.mockResolvedValue({ conversation: conv(), messages: [], hasMore: false, nextBefore: null });
    svc.markRead.mockResolvedValue({});
    svc.send.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(msg("m3", { text: "Retry me" }));
    thread(conv());
    await screen.findByText("Say hello");
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Retry me" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(svc.send).toHaveBeenCalledTimes(2));
    expect(svc.send.mock.calls[0][2]).toBe(svc.send.mock.calls[1][2]);
  });

  it("shows a read receipt on my latest seen message", async () => {
    const c = conv({ otherLastReadAt: "2026-11-13T10:00:02.000Z" });
    svc.messages.mockResolvedValue({ conversation: c, messages: [msg("m1"), msg("m2"), msg("m3")], hasMore: false, nextBefore: null });
    svc.markRead.mockResolvedValue({});
    thread(c);
    await screen.findByText("text m3");
    expect(screen.getAllByText("Seen")).toHaveLength(1);
    expect(screen.getByText("text m2").parentElement).toHaveTextContent("Seen");
  });

  it("completed trips are read-only history without a message box", async () => {
    const c = conv({ bookingStatus: "completed", canSend: false });
    svc.messages.mockResolvedValue({ conversation: c, messages: [msg("m1")], hasMore: false, nextBefore: null });
    svc.markRead.mockResolvedValue({});
    thread(c);
    await screen.findByText("text m1");
    expect(screen.getByText(/read-only history/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Message")).toBeNull();
  });

  it("loads earlier pages with the cursor", async () => {
    svc.messages
      .mockResolvedValueOnce({ conversation: conv(), messages: [msg("m5")], hasMore: true, nextBefore: "m5" })
      .mockResolvedValueOnce({ conversation: conv(), messages: [msg("m1")], hasMore: false, nextBefore: null });
    svc.markRead.mockResolvedValue({});
    thread(conv());
    fireEvent.click(await screen.findByRole("button", { name: "Load earlier messages" }));
    expect(await screen.findByText("text m1")).toBeInTheDocument();
    expect(svc.messages).toHaveBeenLastCalledWith("c1", "m5");
    expect(screen.queryByRole("button", { name: "Load earlier messages" })).toBeNull();
  });
});
