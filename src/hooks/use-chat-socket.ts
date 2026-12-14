import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { acquireSocket, releaseSocket } from "@/lib/realtime";
import type { ChatMessage } from "@/services/chatService";

export type SocketState = "connecting" | "online" | "offline";
export interface ChatSocketHandlers {
  onMessage?: (conversationId: string, message: ChatMessage) => void;
  onRead?: (conversationId: string, readerId: string, readAt: string) => void;
  onTyping?: (conversationId: string, userId: string, typing: boolean) => void;
  /** Fired after a reconnect so callers can refetch anything missed. */
  onReconnect?: () => void;
}

export function useChatSocket(enabled: boolean, handlers: ChatSocketHandlers) {
  const ref = useRef(handlers);
  ref.current = handlers;
  const [socket, setSocket] = useState<Socket | null>(null);
  const [state, setState] = useState<SocketState>("connecting");

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let s: Socket | null = null;
    let wasOffline = false;
    const onConnect = () => { setState("online"); if (wasOffline) ref.current.onReconnect?.(); wasOffline = false; };
    const onDisconnect = () => { wasOffline = true; setState("offline"); };
    const onError = () => { wasOffline = true; setState("offline"); };
    const onMessage = (p: { conversationId: string; message: ChatMessage }) => ref.current.onMessage?.(p.conversationId, p.message);
    const onRead = (p: { conversationId: string; readerId: string; readAt: string }) => ref.current.onRead?.(p.conversationId, p.readerId, p.readAt);
    const onTyping = (p: { conversationId: string; userId: string; typing: boolean }) => ref.current.onTyping?.(p.conversationId, p.userId, p.typing);
    void acquireSocket().then((sock) => {
      if (!alive) { releaseSocket(); return; }
      s = sock;
      setSocket(sock);
      setState(sock.connected ? "online" : "connecting");
      sock.on("connect", onConnect); sock.on("disconnect", onDisconnect); sock.on("connect_error", onError);
      sock.on("message:new", onMessage); sock.on("conversation:read", onRead); sock.on("typing", onTyping);
    });
    return () => {
      alive = false;
      if (s) {
        s.off("connect", onConnect); s.off("disconnect", onDisconnect); s.off("connect_error", onError);
        s.off("message:new", onMessage); s.off("conversation:read", onRead); s.off("typing", onTyping);
        releaseSocket();
      }
    };
  }, [enabled]);

  return { socket, state };
}
