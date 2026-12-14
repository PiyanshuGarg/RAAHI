import { Link } from "@tanstack/react-router";
import type { Booking, BookingStatus } from "@/types";
import { addMinutes, inr, prettyDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS: Record<BookingStatus, string> = {
  confirmed: "bg-accent text-forest",
  pending: "bg-warning/20 text-coral-foreground",
  rejected: "bg-destructive/10 text-destructive",
  cancelled: "bg-destructive/10 text-destructive",
  completed: "bg-secondary text-muted-foreground",
};

export function StatusPill({ status }: { status: BookingStatus | string }) {
  return <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider", STATUS[status as BookingStatus] ?? "bg-secondary")}>{status}</span>;
}

export function TripCard({ b, actions }: { b: Booking; actions?: React.ReactNode }) {
  const r = b.rideSnapshot;
  return (
    <article className="hairline-card flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
      <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-forest text-center text-forest-foreground">
        <span className="font-display text-2xl leading-none">{new Date(r.date + "T00:00:00").getDate()}</span>
        <span className="text-[10px] font-bold uppercase">{new Date(r.date + "T00:00:00").toLocaleString("en", { month: "short" })}</span>
      </div>
      <div className="flex-1">
        <div className="flex flex-wrap items-center gap-2"><StatusPill status={b.status} /><span className="font-mono text-xs text-muted-foreground">{b.reference}</span></div>
        <Link to="/ride/$rideId" params={{ rideId: b.rideId }} className="mt-1 block font-display text-xl hover:text-forest">{r.origin.name} → {r.destination.name}</Link>
        <p className="text-sm text-muted-foreground">{prettyDate(r.date)} · {r.departure}–{addMinutes(r.departure, r.route.durationMin).time}{r.route.isSample && " (arrival estimated)"} · {b.seats} seat{b.seats > 1 ? "s" : ""} · {inr(b.total)} · with {r.driver.name}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </article>
  );
}
