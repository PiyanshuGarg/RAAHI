import { Link, useRouterState } from "@tanstack/react-router";
import { Compass, Home, PlusCircle, Ticket, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { to: "/", label: "Home", icon: Home, exact: true },
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/offer-ride", label: "Offer", icon: PlusCircle },
  { to: "/dashboard", label: "Trips", icon: Ticket },
  { to: "/profile", label: "Profile", icon: UserRound },
] as const;

export function MobileBar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <nav aria-label="Quick" className="fixed inset-x-3 bottom-3 z-40 rounded-2xl border border-border bg-card/95 shadow-float backdrop-blur-md lg:hidden">
      <ul className="grid grid-cols-5">
        {ITEMS.map(({ to, label, icon: Icon, ...rest }) => {
          const active = "exact" in rest ? path === to : path.startsWith(to);
          return (
            <li key={to}>
              <Link to={to} className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold transition-colors", active ? "text-forest" : "text-muted-foreground")}>
                <Icon className={cn("size-5", active && "stroke-[2.4]")} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
