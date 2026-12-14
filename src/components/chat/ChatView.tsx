import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, CheckCheck, Flag, Lock, MessageCircle, RotateCw, SendHorizontal, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/States";
import { cn } from "@/lib/utils";
import { prettyDate } from "@/lib/format";
import { useChatSocket, type SocketState } from "@/hooks/use-chat-socket";
import {
  chatService, mergeMessages, newClientId, otherParty, MAX_MESSAGE_LENGTH,
  type ChatMessage, type Conversation,
} from "@/services/chatService";
import { signalNotificationsChanged } from "@/services/notificationService";

const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};
const listTime = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? time(iso) : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const initials = (name?: string) => (name || "?").split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

function Avatar({ name, size = "md" }: { name?: string; size?: "sm" | "md" }) {
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-forest font-bold text-forest-foreground", size === "sm" ? "size-9 text-xs" : "size-11 text-sm")}>
      {initials(name)}
    </span>
  );
}

const closedReason = (c: Conversation) =>
  c.bookingStatus === "completed" ? "This trip is completed. The conversation is kept as read-only history."
    : c.ride?.status === "cancelled" ? "This ride was cancelled. New messages can't be sent."
      : "This booking is no longer active. New messages can't be sent.";

export function ConversationList({ items, selectedId, onSelect }: { items: Conversation[]; selectedId?: string; onSelect: (id: string) => void }) {
  return (
    <ul className="divide-y divide-border" aria-label="Conversations">
      {items.map((c) => {
        const other = otherParty(c);
        const active = c.id === selectedId;
        return (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onSelect(c.id)}
              aria-current={active ? "true" : undefined}
              className={cn("flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-secondary", active && "bg-secondary")}
            >
              <Avatar name={other?.name} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-bold">{other?.name ?? "Co-traveller"}</span>
                  {c.lastMessage && <span className="shrink-0 text-[11px] text-muted-foreground">{listTime(c.lastMessage.at)}</span>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {c.myRole === "driver" ? "Passenger" : "Driver"} · {c.ride ? `${c.ride.origin} → ${c.ride.destination}` : "Trip"}
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-2">
                  <span className={cn("truncate text-sm", c.unreadCount ? "font-semibold text-foreground" : "text-muted-foreground")}>
                    {c.lastMessage ? `${c.lastMessage.mine ? "You: " : ""}${c.lastMessage.text}` : "No messages yet"}
                  </span>
                  {c.unreadCount > 0 && (
                    <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-coral px-1.5 text-[0.65rem] font-bold leading-5 text-primary-foreground" aria-label={`${c.unreadCount} unread`}>
                      {c.unreadCount > 99 ? "99+" : c.unreadCount}
                    </span>
                  )}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface ThreadProps {
  conversation: Conversation;
  socketState: SocketState;
  socket: ReturnType<typeof useChatSocket>["socket"];
  incoming: { seq: number; message: ChatMessage } | null;
  readEvent: { seq: number; readAt: string } | null;
  typing: boolean;
  reconnectSeq: number;
  onBack: () => void;
  onActivity: (c: Partial<Conversation> & { id: string }) => void;
}

export function ChatThread({ conversation, socket, socketState, incoming, readEvent, typing, reconnectSeq, onBack, onActivity }: ThreadProps) {
  const [conv, setConv] = useState(conversation);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [draft, setDraft] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reporting, setReporting] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const lastTyping = useRef(0);
  const other = otherParty(conv);
  const id = conversation.id;

  const scrollToBottom = () => requestAnimationFrame(() => { const el = scroller.current; if (el) el.scrollTop = el.scrollHeight; });

  const markRead = useCallback(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    const done = () => { onActivity({ id, unreadCount: 0 }); signalNotificationsChanged(); };
    if (socket?.connected) socket.emit("conversation:read", { conversationId: id }, done);
    else chatService.markRead(id).then(done).catch(() => {});
  }, [id, socket, onActivity]);

  const loadLatest = useCallback(async () => {
    try {
      const page = await chatService.messages(id);
      setConv(page.conversation);
      setMessages((prev) => (prev ? mergeMessages(prev, page.messages) : page.messages));
      setHasMore((h) => (messagesRef.current ? h : page.hasMore));
      setCursor((c) => (messagesRef.current ? c : page.nextBefore));
      setError(null);
      stickToBottom.current = true;
      scrollToBottom();
      markRead();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load messages.");
    }
  }, [id, markRead]);
  const messagesRef = useRef<ChatMessage[] | null>(null);
  messagesRef.current = messages;

  useEffect(() => { setConv(conversation); setMessages(null); messagesRef.current = null; setHasMore(false); setCursor(null); setDraft(""); void loadLatest(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setConv((c) => ({ ...c, ...conversation, otherLastReadAt: conversation.otherLastReadAt ?? c.otherLastReadAt })); }, [conversation]);
  useEffect(() => { if (reconnectSeq > 0) void loadLatest(); }, [reconnectSeq]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!incoming || incoming.message.conversationId !== id) return;
    setMessages((prev) => mergeMessages(prev ?? [], [incoming.message]));
    if (stickToBottom.current || incoming.message.mine) scrollToBottom();
    if (!incoming.message.mine) markRead();
  }, [incoming]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (readEvent) setConv((c) => ({ ...c, otherLastReadAt: readEvent.readAt })); }, [readEvent]);

  useEffect(() => {
    const onVisible = () => { if (!document.hidden) markRead(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [markRead]);

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    const el = scroller.current;
    const prevHeight = el?.scrollHeight ?? 0;
    try {
      const page = await chatService.messages(id, cursor);
      setMessages((prev) => mergeMessages(prev ?? [], page.messages));
      setHasMore(page.hasMore); setCursor(page.nextBefore);
      requestAnimationFrame(() => { if (el) el.scrollTop = el.scrollHeight - prevHeight; });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't load earlier messages."); }
    finally { setLoadingOlder(false); }
  };

  const deliver = async (msg: ChatMessage) => {
    try {
      let saved: ChatMessage;
      if (socket?.connected) {
        const res = await socket.timeout(8000).emitWithAck("message:send", { conversationId: id, text: msg.text, clientId: msg.clientId }) as { ok: boolean; message?: ChatMessage; error?: string };
        if (!res.ok || !res.message) throw new Error(res.error || "Message not sent.");
        saved = res.message;
      } else {
        saved = await chatService.send(id, msg.text, msg.clientId!);
      }
      setMessages((prev) => mergeMessages(prev ?? [], [{ ...saved, mine: true }]));
      onActivity({ id, lastMessage: { text: saved.text, senderId: saved.senderId, mine: true, at: saved.createdAt }, updatedAt: saved.createdAt });
    } catch (e) {
      setMessages((prev) => (prev ?? []).map((m) => (m.clientId === msg.clientId ? { ...m, pending: false, failed: true } : m)));
      toast.error(e instanceof Error ? e.message : "Message not sent.");
    }
  };

  const send = () => {
    const text = draft.trim();
    if (!text || text.length > MAX_MESSAGE_LENGTH || !conv.canSend) return;
    const clientId = newClientId();
    const optimistic: ChatMessage = { id: `local-${clientId}`, conversationId: id, senderId: "me", mine: true, text, clientId, createdAt: new Date().toISOString(), pending: true };
    setMessages((prev) => [...(prev ?? []), optimistic]);
    setDraft("");
    socket?.emit("typing", { conversationId: id, typing: false });
    lastTyping.current = 0;
    stickToBottom.current = true;
    scrollToBottom();
    void deliver(optimistic);
  };

  const retry = (m: ChatMessage) => {
    setMessages((prev) => (prev ?? []).map((x) => (x.clientId === m.clientId ? { ...x, pending: true, failed: false } : x)));
    void deliver(m);
  };

  const onDraft = (v: string) => {
    setDraft(v);
    if (socket?.connected && conv.canSend && v.trim() && Date.now() - lastTyping.current > 2500) {
      lastTyping.current = Date.now();
      socket.emit("typing", { conversationId: id, typing: true });
    }
  };

  const submitReport = async () => {
    if (reason.trim().length < 10) return;
    setReporting(true);
    try {
      const r = await chatService.report(id, reason.trim());
      toast.success(r.alreadyReported ? "You've already reported this conversation." : "Report sent. RAAHI's team will review it.");
      setReportOpen(false); setReason("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't send the report."); }
    finally { setReporting(false); }
  };

  const lastMineSeen = useMemo(() => {
    if (!messages || !conv.otherLastReadAt) return null;
    const mine = messages.filter((m) => m.mine && !m.pending && !m.failed);
    const seen = mine.filter((m) => m.createdAt <= conv.otherLastReadAt!);
    return seen.length ? seen[seen.length - 1].id : null;
  }, [messages, conv.otherLastReadAt]);

  return (
    <section className="flex h-full min-h-0 flex-col" aria-label={`Conversation with ${other?.name ?? "co-traveller"}`}>
      <header className="flex items-center gap-3 border-b border-border px-3 py-3 sm:px-5">
        <Button variant="ghost" size="icon" className="lg:hidden" onClick={onBack} aria-label="Back to conversations"><ArrowLeft className="size-5" /></Button>
        <Avatar name={other?.name} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{other?.name ?? "Co-traveller"} <span className="font-normal text-muted-foreground">· {conv.myRole === "driver" ? "Passenger" : "Driver"}</span></p>
          <p className="truncate text-xs text-muted-foreground">
            {conv.ride ? <Link to="/ride/$rideId" params={{ rideId: conv.rideId }} className="hover:text-forest">{conv.ride.origin} → {conv.ride.destination} · {prettyDate(conv.ride.date)} · {conv.ride.departure}</Link> : "Trip"}
            {conv.bookingReference && <span className="font-mono"> · {conv.bookingReference}</span>}
          </p>
        </div>
        {socketState === "offline" && <span className="hidden items-center gap-1 rounded-md bg-secondary px-2 py-1 text-[11px] font-semibold text-muted-foreground sm:flex" role="status"><WifiOff className="size-3.5" />Reconnecting…</span>}
        <Button variant="ghost" size="icon" onClick={() => setReportOpen(true)} aria-label="Report this conversation"><Flag className="size-4" /></Button>
      </header>

      <div
        ref={scroller}
        onScroll={(e) => { const el = e.currentTarget; stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}
        className="min-h-0 flex-1 overflow-y-auto bg-secondary/40 px-3 py-4 sm:px-6"
        aria-live="polite"
      >
        {error && !messages ? (
          <ErrorState title="Couldn't load messages" body={error} action={<Button variant="outline" onClick={() => void loadLatest()}><RotateCw />Try again</Button>} />
        ) : !messages ? (
          <div className="space-y-3"><Skeleton className="h-10 w-2/3" /><Skeleton className="ml-auto h-10 w-1/2" /><Skeleton className="h-10 w-3/5" /></div>
        ) : (
          <>
            {hasMore && (
              <div className="mb-3 flex justify-center">
                <Button size="sm" variant="outline" onClick={() => void loadOlder()} disabled={loadingOlder}>{loadingOlder ? "Loading…" : "Load earlier messages"}</Button>
              </div>
            )}
            {messages.length === 0 ? (
              <div className="grid h-full place-items-center py-10 text-center">
                <div className="max-w-xs">
                  <MessageCircle className="mx-auto size-8 text-forest" />
                  <p className="mt-2 font-display text-xl">Say hello</p>
                  <p className="mt-1 text-sm text-muted-foreground">Agree on a pickup point or share a quick update. Never share passwords or payment details in chat.</p>
                </div>
              </div>
            ) : (
              <ol className="space-y-1.5">
                {messages.map((m, i) => {
                  const showDay = i === 0 || dayLabel(messages[i - 1].createdAt) !== dayLabel(m.createdAt);
                  return (
                    <li key={m.clientId || m.id}>
                      {showDay && <p className="my-3 text-center text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{dayLabel(m.createdAt)}</p>}
                      <div className={cn("flex", m.mine ? "justify-end" : "justify-start")}>
                        <div className={cn(
                          "max-w-[82%] rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[70%]",
                          m.mine ? "rounded-br-md bg-forest text-forest-foreground" : "rounded-bl-md bg-card text-foreground",
                          m.failed && "opacity-70",
                        )}>
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-[10px]", m.mine ? "text-forest-foreground/70" : "text-muted-foreground")}>
                            {time(m.createdAt)}
                            {m.mine && (m.pending ? <span>· Sending…</span> : m.failed ? null : m.id === lastMineSeen ? <><CheckCheck className="size-3" aria-hidden /><span>Seen</span></> : <Check className="size-3" aria-label="Sent" />)}
                          </p>
                        </div>
                      </div>
                      {m.failed && (
                        <p className="mt-0.5 text-right text-[11px] text-destructive">Not sent · <button type="button" className="font-semibold underline" onClick={() => retry(m)}>Retry</button></p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            {typing && <p className="mt-2 text-xs italic text-muted-foreground" role="status">{other?.name?.split(" ")[0] ?? "They"} is typing…</p>}
          </>
        )}
      </div>

      {conv.canSend ? (
        <form
          className="flex items-end gap-2 border-t border-border bg-background px-3 py-3 sm:px-5"
          onSubmit={(e) => { e.preventDefault(); send(); }}
        >
          <div className="flex-1">
            <Label htmlFor="chat-input" className="sr-only">Message</Label>
            <Textarea
              id="chat-input"
              value={draft}
              onChange={(e) => onDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
              placeholder={`Message ${other?.name?.split(" ")[0] ?? ""}`.trim()}
              maxLength={MAX_MESSAGE_LENGTH}
              rows={1}
              className="max-h-32 min-h-11 resize-none rounded-2xl"
            />
            {draft.length > MAX_MESSAGE_LENGTH - 200 && <p className="mt-1 text-right text-[11px] text-muted-foreground">{draft.length}/{MAX_MESSAGE_LENGTH}</p>}
          </div>
          <Button type="submit" size="icon" className="size-11 shrink-0 rounded-full" disabled={!draft.trim() || !messages} aria-label="Send message"><SendHorizontal className="size-5" /></Button>
        </form>
      ) : (
        <p className="flex items-center gap-2 border-t border-border bg-background px-5 py-4 text-sm text-muted-foreground"><Lock className="size-4 shrink-0" />{closedReason(conv)}</p>
      )}

      <Dialog open={reportOpen} onOpenChange={(o) => !reporting && setReportOpen(o)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>Report this conversation</DialogTitle>
            <DialogDescription>RAAHI's safety team can only read a conversation after it's reported, and every review is recorded.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="report-reason">What happened?</Label>
            <Textarea id="report-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="At least 10 characters" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReportOpen(false)} disabled={reporting}>Cancel</Button>
            <Button variant="destructive" onClick={() => void submitReport()} disabled={reporting || reason.trim().length < 10}>{reporting ? "Sending…" : "Send report"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function NoConversations() {
  return <EmptyState icon={<MessageCircle className="size-6" />} title="No conversations yet" body="Once a driver accepts a booking, you can chat with them here about pickup and timing." action={<Button asChild variant="outline"><Link to="/dashboard">View my trips</Link></Button>} />;
}
