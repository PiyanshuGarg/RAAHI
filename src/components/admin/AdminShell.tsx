import { Link, useNavigate } from "@tanstack/react-router";
import { BadgeCheck, CalendarCheck, Car, FileClock, LayoutDashboard, LogOut, Menu, MessageSquareWarning, Route as RouteIcon, Settings, ShieldCheck, Users, Flag, Wallet } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/common/States";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useDemo } from "@/store/demoStore";
import { useLogout } from "@/hooks/use-logout";
import { config } from "@/lib/config";

const NAV = [
  { to: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
  { to: "/admin/driver-verifications", label: "Verifications", icon: BadgeCheck },
  { to: "/admin/drivers", label: "Drivers", icon: Car },
  { to: "/admin/users", label: "Users", icon: Users },
  { to: "/admin/rides", label: "Rides", icon: RouteIcon },
  { to: "/admin/bookings", label: "Bookings", icon: CalendarCheck },
  { to: "/admin/payments", label: "Payments", icon: Wallet },
  { to: "/admin/reviews", label: "Reviews", icon: MessageSquareWarning },
  { to: "/admin/sos-incidents", label: "SOS incidents", icon: Flag },
  { to: "/admin/active-trips", label: "Active trips", icon: RouteIcon },
  { to: "/admin/chat-reports", label: "Chat reports", icon: Flag },
  { to: "/admin/audit-logs", label: "Audit logs", icon: FileClock },
  { to: "/admin/settings", label: "Settings", icon: Settings },
] as const;

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin" className="flex flex-col gap-1">
      {NAV.map(({ to, label, icon: Icon }) => (
        <Link key={to} to={to} onClick={onNavigate}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-primary-foreground/75 transition-colors hover:bg-primary-foreground/10 hover:text-primary-foreground"
          activeProps={{ className: "bg-primary-foreground/15 !text-primary-foreground" }}>
          <Icon className="size-4" />{label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * Admin chrome + cosmetic guard. NOT a security boundary: every admin API
 * re-verifies the session and the admin role on the server.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const ready = useDemo((s) => s.ready);
  const stored = useDemo((s) => s.user);
  const user = stored && !stored.demo && stored.role === "admin" ? stored : null;
  const navigate = useNavigate();
  const sent = useRef(false);
  const [open, setOpen] = useState(false);
  const { logout, busy } = useLogout();

  useEffect(() => {
    if (ready && !user && !sent.current) { sent.current = true; void navigate({ to: "/admin/login", replace: true }); }
  }, [ready, user, navigate]);

  if (!ready || !user) {
    return <div className="mx-auto max-w-5xl space-y-4 p-10"><Skeleton className="h-12 w-1/3" /><Skeleton className="h-48" /></div>;
  }

  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-8 p-5">
      <div className="flex items-center gap-2"><Logo tone="light" /><span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-forest">Admin</span></div>
      <SideNav onNavigate={onNavigate} />
      <div className="mt-auto space-y-3 border-t border-primary-foreground/15 pt-4 text-primary-foreground/80">
        <p className="truncate text-sm font-semibold text-primary-foreground">{user.name}</p>
        <p className="truncate text-xs">{user.email}</p>
        <Button variant="secondary" size="sm" className="w-full" disabled={busy} onClick={() => void logout()}>
          <LogOut className="size-4" />{busy ? "Signing out…" : "Sign out"}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-muted/40">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 bg-primary lg:block">{sidebar()}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b bg-card px-4 py-3 lg:px-8">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open admin menu" onClick={() => setOpen(true)}><Menu className="size-5" /></Button>
            <ShieldCheck className="size-4 text-primary" />
            <span className="text-sm font-semibold">RAAHI Admin Console</span>
          </div>
          {config.useMock && <span className="text-xs font-semibold text-destructive">Server not connected</span>}
        </header>
        <main id="main" className="flex-1 p-4 lg:p-8">{children}</main>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 border-0 bg-primary p-0">
          <SheetTitle className="sr-only">Admin menu</SheetTitle>
          {sidebar(() => setOpen(false))}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function AdminPageHeader({ title, description, children }: { title: string; description: string; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="text-3xl font-normal">{title}</h1><p className="mt-1 text-sm text-muted-foreground">{description}</p></div>
      {children}
    </div>
  );
}

const TONES: Record<string, string> = {
  scheduled: "bg-accent text-forest", confirmed: "bg-accent text-forest", completed: "bg-secondary text-secondary-foreground",
  pending: "bg-warning/20 text-foreground", visible: "bg-accent text-forest", hidden: "bg-destructive/15 text-destructive", cancelled: "bg-muted text-muted-foreground", rejected: "bg-destructive/15 text-destructive",
  admin: "bg-primary text-primary-foreground", driver: "bg-accent text-forest", passenger: "bg-secondary text-secondary-foreground",
};
export function AdminBadge({ value }: { value: string }) {
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${TONES[value] ?? "bg-muted text-muted-foreground"}`}>{value}</span>;
}
