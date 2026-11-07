import { Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";

const COLS = [
  { title: "Travel", links: [{ to: "/explore", label: "Explore rides" }, { to: "/how-it-works", label: "How it works" }, { to: "/dashboard", label: "My trips" }] },
  { title: "Drive", links: [{ to: "/offer-ride", label: "Offer a ride" }, { to: "/driver", label: "Driver workspace" }] },
  { title: "RAAHI", links: [{ to: "/safety", label: "Safety" }, { to: "/login", label: "Sign in" }, { to: "/signup", label: "Create account" }] },
] as const;

export function Footer() {
  return (
    <footer className="bg-forest-deep pb-28 pt-20 text-forest-foreground lg:pb-12">
      <div className="container-r grid gap-12 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div>
          <Logo tone="light" />
          <p className="mt-5 max-w-xs font-display text-2xl leading-snug">Har Safar, Saath Saath.</p>
          <p className="mt-4 max-w-xs text-sm text-forest-foreground/60">A portfolio project. All rides, people and bookings shown are demo data.</p>
        </div>
        {COLS.map((c) => (
          <div key={c.title}>
            <p className="eyebrow text-lime">{c.title}</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {c.links.map((l) => (
                <li key={l.to}><Link to={l.to} className="text-forest-foreground/75 transition-colors hover:text-forest-foreground">{l.label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="container-r mt-16 flex flex-col justify-between gap-2 border-t border-forest-foreground/10 pt-6 text-xs text-forest-foreground/50 sm:flex-row">
        <span>© 2026 RAAHI. Built as a college portfolio project.</span>
        <span>Map data © OpenStreetMap contributors</span>
      </div>
    </footer>
  );
}
