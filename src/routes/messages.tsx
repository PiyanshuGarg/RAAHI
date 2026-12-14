import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageCircle, RotateCw } from "lucide-react";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { ChatThread, ConversationList, NoConversations } from "@/components/chat/ChatView";
import { EmptyState, ErrorState, Skeleton } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/store/demoStore";
import { useChatSocket } from "@/hooks/use-chat-socket";
import { chatAvailable, chatService, type ChatMessage, type Conversation } from "@/services/chatService";
import { cn } from "@/lib/utils";

interface MessagesSearch { c?: string; booking?: string }
const isId = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);

export const Route = createFileRoute("/messages")({
  validateSearch: (s: Record<string, unknown>): MessagesSearch => ({ c: isId(s.c) ? s.c : undefined, booking: isId(s.booking) ? s.booking : undefined }),
  head: () => ({
    meta: [
      { title: "Messages — RAAHI" },
      { name: "description", content: "Chat with your RAAHI driver or passengers about pickup points and timing for confirmed trips." },
      { property: "og:title", content: "Messages — RAAHI" },
      { property: "og:description", content: "Booking-linked chat between passengers and drivers on RAAHI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth message="Sign in to see your messages.">
      <Messages />
    </RequireAuth>
  ),
});

function Messages() {
  const { c: selectedId, booking } = Route.useSearch();
  const navigate = useNavigate({ from: "/messages" });
  const user = useDemo((s) => s.user);
  const realSession = chatAvailable() && !!user && !user.demo;
  const [items, setItems] = useState<Conversation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [incoming, setIncoming] = useState<{ seq: number; message: ChatMessage } | null>(null);
  const [readEvent, setReadEvent] = useState<{ seq: number; conversationId: string; readAt: string } | null>(null);
  const [typingIn, setTypingIn] = useState<string | null>(null);
  const [reconnectSeq, setReconnectSeq] = useState(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const seq = useRef(0);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const refreshList = useCallback(async () => {
    try { const r = await chatService.list(); setItems(r.conversations); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't load conversations."); }
  }, []);
  useEffect(() => { if (realSession) void refreshList(); }, [realSession, refreshList, reload]);

  // ?booking=<id> opens (or creates, for confirmed bookings) that booking's chat.
  useEffect(() => {
    if (!realSession || !booking) return;
    let alive = true;
    setOpenError(null);
    chatService.openForBooking(booking)
      .then((conv) => {
        if (!alive) return;
        setItems((prev) => (prev && !prev.some((x) => x.id === conv.id) ? [conv, ...prev] : prev));
        void navigate({ search: { c: conv.id }, replace: true });
      })
      .catch((e) => alive && setOpenError(e instanceof Error ? e.message : "Couldn't open this chat."));
    return () => { alive = false; };
  }, [realSession, booking, navigate]);

  const patch = useCallback((p: Partial<Conversation> & { id: string }) => {
    setItems((prev) => {
      if (!prev) return prev;
      const next = prev.map((x) => (x.id === p.id ? { ...x, ...p } : x));
      return next.sort((a, b) => (b.lastMessage?.at ?? b.updatedAt).localeCompare(a.lastMessage?.at ?? a.updatedAt));
    });
  }, []);

  const { socket, state } = useChatSocket(realSession, {
    onMessage: (conversationId, message) => {
      setIncoming({ seq: ++seq.current, message });
      if (typingIn === conversationId) setTypingIn(null);
      setItems((prev) => {
        if (!prev) return prev;
        if (!prev.some((x) => x.id === conversationId)) { void refreshList(); return prev; }
        const viewing = selectedRef.current === conversationId && !document.hidden;
        return prev.map((x) => x.id !== conversationId ? x : {
          ...x,
          lastMessage: { text: message.text, senderId: message.senderId, mine: !!message.mine, at: message.createdAt },
          unreadCount: message.mine || viewing ? x.unreadCount : x.unreadCount + 1,
          updatedAt: message.createdAt,
        }).sort((a, b) => (b.lastMessage?.at ?? b.updatedAt).localeCompare(a.lastMessage?.at ?? a.updatedAt));
      });
    },
    onRead: (conversationId, readerId, readAt) => {
      if (readerId === user?.id) return;
      setReadEvent({ seq: ++seq.current, conversationId, readAt });
      patch({ id: conversationId, otherLastReadAt: readAt });
    },
    onTyping: (conversationId, _userId, typing) => {
      clearTimeout(typingTimer.current);
      setTypingIn(typing ? conversationId : null);
      if (typing) typingTimer.current = setTimeout(() => setTypingIn(null), 4000);
    },
    onReconnect: () => { setReconnectSeq((n) => n + 1); void refreshList(); },
  });
  useEffect(() => () => clearTimeout(typingTimer.current), []);
  // Keep the chat card anchored under the fixed header when switching views.
  useEffect(() => { window.scrollTo({ top: 0 }); }, [selectedId]);

  const selected = useMemo(() => items?.find((x) => x.id === selectedId) ?? null, [items, selectedId]);
  // A selected ID that isn't in the list yet (e.g. just created) is fetched directly.
  useEffect(() => {
    if (!realSession || !selectedId || !items || selected) return;
    chatService.get(selectedId)
      .then((conv) => setItems((prev) => (prev && !prev.some((x) => x.id === conv.id) ? [conv, ...prev] : prev)))
      .catch((e) => setOpenError(e instanceof Error ? e.message : "Conversation not found."));
  }, [realSession, selectedId, items, selected]);

  if (!realSession) {
    return (
      <div className="container-r pb-24 pt-28">
        <EmptyState icon={<MessageCircle className="size-6" />} title="Chat needs the RAAHI server" body="Messages are only available with a real account on the connected RAAHI server. The local demo doesn't create conversations." />
      </div>
    );
  }

  const select = (id: string) => { setOpenError(null); void navigate({ search: { c: id } }); };
  const showThreadOnMobile = !!selectedId;

  return (
    <div className="container-r pb-24 pt-20 sm:pt-28 lg:pb-12">
      <div className="mb-5 hidden sm:block">
        <h1 className="text-4xl">Messages</h1>
        <p className="mt-1 text-sm text-muted-foreground">Chats open once a driver accepts a booking. Completed trips stay as read-only history.</p>
      </div>
      <div className="hairline-card grid h-[calc(100dvh-11rem)] min-h-[26rem] grid-cols-1 overflow-hidden p-0 sm:h-[calc(100dvh-17rem)] lg:h-[calc(100dvh-15rem)] lg:grid-cols-[22rem_minmax(0,1fr)]">
        <aside className={cn("min-h-0 min-w-0 overflow-y-auto border-border lg:block lg:border-r", showThreadOnMobile ? "hidden" : "block")}>
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h2 className="font-display text-xl sm:hidden">Messages</h2>
            <p className="hidden text-xs font-bold uppercase tracking-wider text-muted-foreground sm:block">Conversations</p>
            <Button variant="ghost" size="icon" onClick={() => setReload((n) => n + 1)} aria-label="Refresh conversations"><RotateCw className="size-4" /></Button>
          </div>
          {error ? (
            <div className="p-4"><ErrorState body={error} action={<Button variant="outline" onClick={() => setReload((n) => n + 1)}>Try again</Button>} /></div>
          ) : !items ? (
            <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
          ) : items.length === 0 ? (
            <div className="p-4"><NoConversations /></div>
          ) : (
            <ConversationList items={items} selectedId={selectedId} onSelect={select} />
          )}
        </aside>
        <div className={cn("min-h-0 min-w-0", showThreadOnMobile || openError ? "block" : "hidden lg:block")}>
          {openError ? (
            <div className="grid h-full place-items-center p-6">
              <ErrorState title="Can't open this chat" body={openError} action={<Button variant="outline" onClick={() => { setOpenError(null); void navigate({ search: {} }); }}>Back to messages</Button>} />
            </div>
          ) : selected ? (
            <ChatThread
              key={selected.id}
              conversation={selected}
              socket={socket}
              socketState={state}
              incoming={incoming}
              readEvent={readEvent && readEvent.conversationId === selected.id ? readEvent : null}
              typing={typingIn === selected.id}
              reconnectSeq={reconnectSeq}
              onBack={() => void navigate({ search: {} })}
              onActivity={patch}
            />
          ) : selectedId || booking ? (
            <div className="space-y-3 p-6"><Skeleton className="h-12" /><Skeleton className="h-40" /></div>
          ) : (
            <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">
              <div><MessageCircle className="mx-auto size-8 text-forest" /><p className="mt-2">Pick a conversation to start chatting.</p></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
