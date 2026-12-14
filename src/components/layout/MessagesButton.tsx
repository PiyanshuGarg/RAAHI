import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { chatService } from "@/services/chatService";
import { NOTIFICATIONS_CHANGED } from "@/services/notificationService";
import { POLL_MS } from "@/components/layout/NotificationBell";

/** Navbar shortcut to Messages with the real unread message count. */
export function MessagesButton({ light }: { light?: boolean }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      if (document.hidden) return;
      chatService.unreadCount().then((n) => alive && setUnread(n)).catch(() => {});
    };
    refresh();
    const t = setInterval(refresh, POLL_MS);
    window.addEventListener(NOTIFICATIONS_CHANGED, refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { alive = false; clearInterval(t); window.removeEventListener(NOTIFICATIONS_CHANGED, refresh); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  return (
    <Button asChild variant={light ? "glass" : "ghost"} size="icon" className="relative">
      <Link to="/messages" aria-label={unread ? `Messages, ${unread} unread` : "Messages"}>
        <MessageCircle className="size-5" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-coral px-1 text-[0.65rem] font-bold leading-5 text-primary-foreground">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Link>
    </Button>
  );
}
