import { Link, useRouterState } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Menu, X, UserRound, ChevronDown, LogOut, LayoutDashboard, LogIn, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/store/demoStore";
import { cn } from "@/lib/utils";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { useLogout } from "@/hooks/use-logout";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { MessagesButton } from "@/components/layout/MessagesButton";
import { config } from "@/lib/config";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

const NAV = [
  { to: "/explore", label: "Explore rides" },
  { to: "/offer-ride", label: "Offer a ride" },
  { to: "/how-it-works", label: "How it works" },
  { to: "/safety", label: "Safety" },
] as const;

export function Navbar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const overHero = path === "/";
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const user = useDemo((s) => s.user);
  const { logout, busy } = useLogout();
  const signOut = () => { setOpen(false); setAccountOpen(false); void logout(); };

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => { setOpen(false); setAccountOpen(false); }, [path, user?.email]);

  const light = overHero && !scrolled && !open;

  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,border-color,backdrop-filter] duration-300",
        light ? "border-b border-transparent" : "border-b border-border bg-background/85 backdrop-blur-md",
      )}
    >
      <nav className="container-r flex h-[4.5rem] items-center justify-between gap-6" aria-label="Main">
        <Link to="/" aria-label="RAAHI home"><Logo tone={light ? "light" : "dark"} /></Link>
        <ul className="hidden items-center gap-1 lg:flex">
          {NAV.map((n) => {
            const active = path.startsWith(n.to);
            return (
              <li key={n.to} className="relative">
                <Link to={n.to} className={cn("relative block rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors", light ? "text-on-image/85 hover:text-on-image" : "text-foreground/70 hover:text-foreground", active && (light ? "text-on-image" : "text-foreground"))}>
                  {n.label}
                  {active && <motion.span layoutId="nav-active" className="absolute inset-x-3.5 -bottom-0.5 h-0.5 rounded-full bg-lime" />}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-1 lg:gap-2">
        {user && !user.demo && !config.useMock && <MessagesButton key={`m-${user.email}`} light={light} />}
        {user && !user.demo && !config.useMock && <NotificationBell key={user.email} role={user.role} light={light} />}
        <div className="hidden items-center gap-2 lg:flex">
          {user ? (
            <DropdownMenu open={accountOpen} onOpenChange={setAccountOpen}>
              <DropdownMenuTrigger asChild>
                <Button variant={light ? "glass" : "ghost"} className="h-auto gap-2 px-2 py-1.5" aria-label={`Account menu for ${user.name}`}>
                  <UserAvatar user={user} /><span className="max-w-28 truncate">{user.name.split(" ")[0]}</span><ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel><p className="truncate">{user.name}</p><p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p></DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild><Link to="/profile"><UserRound />My Profile</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to={user.role === "driver" ? "/driver" : "/dashboard"}><LayoutDashboard />Dashboard</Link></DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={signOut} disabled={busy}><LogOut />Logout</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <DropdownMenu open={accountOpen} onOpenChange={setAccountOpen}>
              <DropdownMenuTrigger asChild>
                <Button variant={light ? "glass" : "outline"} size="icon" className="rounded-full" aria-label="Account menu">
                  <UserRound className="size-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Demo accounts only</DropdownMenuLabel>
                <DropdownMenuItem asChild><Link to="/login"><LogIn />Sign in</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/signup"><UserPlus />Create account</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button asChild variant={light ? "lime" : "default"}>
            <Link to="/explore">Find a ride <ArrowRight className="transition-transform group-hover/btn:translate-x-0.5" /></Link>
          </Button>
        </div>
        <Button variant="ghost" size="icon" className={cn("rounded-lg lg:hidden", light ? "text-on-image" : "text-foreground")} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"}>
          {open ? <X className="size-6" /> : <Menu className="size-6" />}
        </Button>
        </div>
      </nav>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden border-t border-border bg-background lg:hidden">
            <div className="container-r flex max-h-[calc(100dvh-9rem)] flex-col gap-1 overflow-y-auto py-4">
              {NAV.map((n, i) => (
                <motion.div key={n.to} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.05 * i }}>
                  <Link to={n.to} className="block rounded-lg px-3 py-3 font-display text-2xl">{n.label}</Link>
                </motion.div>
              ))}
              {user ? (
                <div className="mt-3 space-y-3 border-t border-border pt-3">
                  <div className="flex min-w-0 items-center gap-3"><UserAvatar user={user} /><div className="min-w-0"><p className="truncate text-sm font-bold">{user.name}</p><p className="truncate text-xs text-muted-foreground">{user.email}</p></div></div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button asChild variant="outline"><Link to="/profile"><UserRound />My Profile</Link></Button>
                    <Button asChild variant="outline"><Link to={user.role === "driver" ? "/driver" : "/dashboard"}><LayoutDashboard />Dashboard</Link></Button>
                  </div>
                  <Button variant="ghost" onClick={signOut} disabled={busy} className="w-full justify-start"><LogOut />Logout</Button>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button asChild variant="outline" size="lg"><Link to="/login"><UserRound />Sign in</Link></Button>
                  <Button asChild size="lg"><Link to="/signup">Create account</Link></Button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}
