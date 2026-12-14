import { acquireSocket, releaseSocket } from "@/lib/realtime";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bell, CheckCheck, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { NOTIFICATIONS_CHANGED, notificationService, type AppNotification } from "@/services/notificationService";

export const POLL_MS = 45_000;

const timeLabel = (iso: string) => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  return d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
};

export function NotificationBell({ role, light }: { role: "passenger" | "driver" | string; light?: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const countBusy = useRef(false);
  const listBusy = useRef(false);
  const alive = useRef(true);

  const refreshCount = useCallback(async () => {
    if (countBusy.current || (typeof document !== "undefined" && document.hidden)) return;
    countBusy.current = true;
    try { const n = await notificationService.unreadCount(); if (alive.current) setUnread(n); }
    catch { /* keep last known count; next poll retries */ }
    finally { countBusy.current = false; }
  }, []);

  const loadList = useCallback(async () => {
    if (listBusy.current) return;
    listBusy.current = true;
    setState("loading");
    try {
      const page = await notificationService.list();
      if (!alive.current) return;
      setItems(page.notifications); setUnread(page.unreadCount); setState("idle");
    } catch { if (alive.current) setState("error"); }
    finally { listBusy.current = false; }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refreshCount();
    const timer = window.setInterval(() => void refreshCount(), POLL_MS);
    const onChange = () => void refreshCount();
    window.addEventListener(NOTIFICATIONS_CHANGED, onChange);
    document.addEventListener("visibilitychange", onChange);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, onChange);
      document.removeEventListener("visibilitychange", onChange);
    };
  }, [refreshCount]);

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    acquireSocket().then(socket => {
      if (cancelled) { releaseSocket(); return; }
      const refresh = () => { void refreshCount(); if (open) void loadList(); window.dispatchEvent(new Event("raahi:payments-changed")); };
      socket.on("payment:changed", refresh); cleanup = () => { socket.off("payment:changed", refresh); releaseSocket(); };
    }).catch(() => {});
    return () => { cancelled = true; cleanup?.(); };
  }, [open, loadList, refreshCount]);

  useEffect(() => { if (open) void loadList(); }, [open, loadList]);

  const markRead = async (n: AppNotification) => {
    if (n.isRead) return;
    setItems((list) => list?.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) ?? null);
    setUnread((c) => Math.max(0, c - 1));
    try { setUnread((await notificationService.markRead(n.id)).unreadCount); } catch { void loadList(); }
  };

  const markAll = async () => {
    setItems((list) => list?.map((x) => ({ ...x, isRead: true })) ?? null);
    setUnread(0);
    try { await notificationService.markAllRead(); } catch { void loadList(); }
  };

  const openItem = (n: AppNotification) => {
    void markRead(n);
    setOpen(false);
    if (["trip_started", "trip_completed", "location_sharing_started", "sos_triggered", "sos_cancelled"].includes(n.type) && n.bookingId) void navigate({ to: "/trip/$bookingId", params: { bookingId: n.bookingId } });
    else if (n.type === "message_received" && n.bookingId) void navigate({ to: "/messages", search: { booking: n.bookingId } });
    else if (role === "driver" && n.verificationId) void navigate({ to: "/driver/verification" });
    else if (role === "driver") void navigate({ to: "/driver" });
    else if (n.rideId && n.type !== "ride_cancelled") void navigate({ to: "/ride/$rideId", params: { rideId: n.rideId } });
    else void navigate({ to: "/dashboard" });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant={light ? "glass" : "ghost"} size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-coral px-1 text-[0.65rem] font-bold leading-5 text-primary-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <p className="font-display text-base font-semibold">Notifications</p>
          <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" disabled={!unread || !items?.length} onClick={markAll}>
            <CheckCheck className="size-4" />Mark all read
          </Button>
        </div>
        <div className="max-h-[22rem] overflow-y-auto" aria-live="polite">
          {state === "error" ? (
            <div className="space-y-3 px-4 py-8 text-center text-sm">
              <p className="text-muted-foreground">Couldn't load notifications.</p>
              <Button size="sm" variant="outline" onClick={() => void loadList()}><RotateCw />Retry</Button>
            </div>
          ) : items === null ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">Loading notifications…</p>
          ) : items.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <Bell className="mx-auto mb-2 size-6 text-muted-foreground" />
              <p className="text-sm font-semibold">You're all caught up</p>
              <p className="mt-1 text-xs text-muted-foreground">Booking updates and ride changes will appear here.</p>
            </div>
          ) : (
            <ul>
              {items.map((n) => (
                <li key={n.id} className={cn("flex gap-2 border-b border-border last:border-0", !n.isRead && "bg-accent/40")}>
                  <button type="button" onClick={() => openItem(n)} className="flex min-w-0 flex-1 gap-3 px-4 py-3 text-left hover:bg-muted/60">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-primary")} aria-hidden />
                    <span className="min-w-0">
                      <span className={cn("block text-sm", n.isRead ? "font-medium text-foreground/80" : "font-bold")}>{n.title}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{n.message}</span>
                      <time dateTime={n.createdAt} className="mt-1 block text-[0.7rem] text-muted-foreground">{timeLabel(n.createdAt)}</time>
                    </span>
                  </button>
                  {!n.isRead && (
                    <button type="button" onClick={() => void markRead(n)} className="shrink-0 px-3 text-xs font-semibold text-primary hover:underline" aria-label={`Mark "${n.title}" as read`}>
                      Read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {state === "loading" && items !== null && <p className="px-4 py-2 text-center text-xs text-muted-foreground">Refreshing…</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
