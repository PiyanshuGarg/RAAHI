import { RatingBadge } from "@/components/ratings/RatingBadge";
import { config } from "@/lib/config";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, BadgeCheck, Briefcase, ChevronDown, Dog, Music, Star, Zap } from "lucide-react";
import { useState } from "react";
import type { Ride } from "@/types";
import type { RouteMatch } from "@/lib/routeMatch";
import { addMinutes, duration, inr, prettyDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export type MatchSearch = { from?: string; to?: string; fromLng: number; fromLat: number; toLng: number; toLat: number };

export function RideCard({ ride, selected, onSelect, match, matchSearch }: { ride: Ride; selected?: boolean; onSelect?: () => void; match?: RouteMatch; matchSearch?: MatchSearch }) {
  const [open, setOpen] = useState(false);
  const arr = addMinutes(ride.departure, ride.route.durationMin);
  const full = ride.seatsAvailable === 0;

  return (
    <motion.article
      layout="position"
      onMouseEnter={onSelect}
      onFocus={onSelect}
      className={cn(
        "group relative rounded-2xl border bg-card p-5 transition-[border-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:shadow-lift",
        selected ? "border-forest shadow-lift ring-1 ring-forest" : "border-border shadow-soft",
        full && "opacity-60",
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid flex-1 grid-cols-[auto_1fr_auto] items-center gap-x-3">
          <time className="font-display text-[1.9rem] leading-none tabular-nums">{ride.departure}</time>
          <div className="relative flex items-center">
            <span className="size-2 rounded-full border-2 border-forest" />
            <span className="h-px flex-1 bg-border" />
            <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[11px] font-bold text-muted-foreground">{ride.route.isSample && "~"}{duration(Math.round(ride.route.durationMin))}</span>
            <span className="h-px flex-1 bg-border" />
            <span className="size-2 rounded-full bg-forest" />
          </div>
          <time className="font-display text-[1.9rem] leading-none tabular-nums text-foreground/80">
            {arr.time}{arr.dayOffset > 0 && <sup className="ml-0.5 text-xs text-coral">+1</sup>}
          </time>
          <p className="mt-1.5 text-sm font-semibold">{ride.origin.name}</p>
          <p className="mt-1.5 text-center text-[11px] text-muted-foreground">{ride.route.distanceKm.toFixed(1)} km · {ride.route.isSample ? "sample" : "road"}</p>
          <p className="mt-1.5 text-right text-sm font-semibold">{ride.destination.name}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-2xl leading-none">{inr(ride.pricePerSeat)}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">per seat</p>
        </div>
      </div>

      {match && <MatchLine match={match} />}

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-border pt-4">
        <div className="flex items-center gap-3">
          {ride.driver.avatar ? (
            <img src={ride.driver.avatar} alt="" loading="lazy" className="size-10 rounded-full object-cover ring-2 ring-background" />
          ) : (
            <span className="flex size-10 items-center justify-center rounded-full bg-secondary text-sm font-bold text-forest ring-2 ring-background" aria-hidden>{ride.driver.name.charAt(0)}</span>
          )}
          <div className="leading-tight">
            <p className="flex items-center gap-1 text-sm font-bold">
              {ride.driver.name}
              {ride.driver.verified.id && <BadgeCheck className="size-4 text-forest" aria-label="ID checked (demo)" />}
            </p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              {config.useMock ? <><Star className="size-3 fill-coral text-coral" /> {ride.driver.rating.toFixed(1)}</> : <RatingBadge average={ride.driver.rating} count={ride.driver.ratingCount} emptyLabel="New driver" />} · {ride.driver.vehicle ? `${ride.driver.vehicle.make} ${ride.driver.vehicle.model}` : "Vehicle not added"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-muted-foreground">
          {ride.instantBooking && <Chip><Zap className="size-3" />Instant</Chip>}
          {ride.preferences.luggage !== "none" && <Chip><Briefcase className="size-3" />{ride.preferences.luggage}</Chip>}
          {ride.preferences.pets && <Chip><Dog className="size-3" />Pets</Chip>}
          <span className={cn("rounded-md px-2 py-1 text-xs font-bold", full ? "bg-destructive/10 text-destructive" : ride.seatsAvailable === 1 ? "bg-coral/15 text-coral-foreground" : "bg-accent text-forest")}>
            {full ? "Full" : `${ride.seatsAvailable} seat${ride.seatsAvailable > 1 ? "s" : ""}`}
          </span>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
            <div className="grid gap-3 pt-4 text-sm sm:grid-cols-2">
              <ol className="space-y-1.5">
                {ride.stops.map((s) => (
                  <li key={s.location.id} className="flex gap-2"><span className="w-11 font-semibold tabular-nums">{s.time}</span><span className="text-muted-foreground">{s.location.name}</span></li>
                ))}
              </ol>
              <ul className="space-y-1.5 text-muted-foreground">
                <li>{prettyDate(ride.date)}</li>
                <li>{ride.preferences.smoking ? "Smoking allowed" : "No smoking"}</li>
                <li className="flex items-center gap-1.5">{ride.preferences.music && <Music className="size-3.5" />}{ride.preferences.music ? "Music on board" : "Quiet ride"}</li>
                {ride.preferences.maxTwoInBack && <li>Max. 2 in the back</li>}
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-4 flex items-center justify-between">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-1 text-xs font-bold text-muted-foreground hover:text-foreground">
          {open ? "Less" : "Details"} <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
        <Link to="/ride/$rideId" params={{ rideId: ride.id }} search={matchSearch ?? {}} className="inline-flex items-center gap-1.5 text-sm font-bold text-forest">
          View ride <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
    </motion.article>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="hidden items-center gap-1 rounded-md border border-border px-1.5 py-1 text-[11px] font-semibold capitalize sm:inline-flex">{children}</span>;
}

export function MatchLine({ match }: { match: RouteMatch }) {
  const km = (n: number) => (n < 1 ? `${Math.round(n * 1000)} m` : `${n.toFixed(1)} km`);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-accent/50 px-3 py-2 text-xs">
      <span className="font-bold text-forest">{match.label} · {match.score}%</span>
      <span className="text-muted-foreground">{match.kind === "direct" ? "On route" : "Needs detour"}</span>
      <span className="text-muted-foreground">Pickup {km(match.pickupKm)} from route</span>
      <span className="text-muted-foreground">Drop-off {km(match.dropKm)} from route</span>
      <span className="text-muted-foreground">Detour +{km(match.detourKm)}</span>
      <span className="text-muted-foreground">Your trip {km(match.tripKm)} · {duration(Math.round(match.tripMin))}</span>
    </div>
  );
}
