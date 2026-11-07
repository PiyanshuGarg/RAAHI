import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, BadgeCheck, Briefcase, Car, Check, CigaretteOff, Cigarette, Copy, Dog, Music, Star, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ownsRide, useDemo } from "@/store/demoStore";
import { bookingService } from "@/services/bookingService";
import { MapPanel } from "@/components/map/MapPanel";
import { PassengerSelector } from "@/components/search/PassengerSelector";
import { EmptyState, Skeleton, DemoBadge } from "@/components/common/States";
import { LoginRequiredNote } from "@/components/auth/RequireAuth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addMinutes, duration, inr, prettyDate } from "@/lib/format";
import type { Booking, Ride } from "@/types";
import { matchRide } from "@/services/matchService";
import { routingAvailable } from "@/services/routingService";
import type { RouteMatch } from "@/lib/routeMatch";
import { MatchLine } from "@/components/rides/RideCard";

export const Route = createFileRoute("/ride/$rideId")({
  validateSearch: (s: Record<string, unknown>): { seats?: number; from?: string; to?: string; fromLng?: number; fromLat?: number; toLng?: number; toLat?: number } => {
    const c = (v: unknown, max: number) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && Math.abs(n) <= max ? n : undefined; };
    return {
      seats: Number.isInteger(Number(s.seats)) && Number(s.seats) >= 1 && Number(s.seats) <= 8 ? Number(s.seats) : undefined,
      from: typeof s.from === "string" ? s.from : undefined,
      to: typeof s.to === "string" ? s.to : undefined,
      fromLng: c(s.fromLng, 180), fromLat: c(s.fromLat, 90), toLng: c(s.toLng, 180), toLat: c(s.toLat, 90),
    };
  },
  head: () => ({
    meta: [
      { title: "Ride details — RAAHI" },
      { name: "description", content: "Route, driver, vehicle, preferences and seat booking for this RAAHI ride." },
      { property: "og:title", content: "Ride details — RAAHI" },
      { property: "og:description", content: "Reserve your seat on this shared ride." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RideDetails,
});

function RideDetails() {
  const { rideId } = Route.useParams();
  const ready = useDemo((s) => s.ready);
  const ride = useDemo((s) => s.rides.find((r) => r.id === rideId));

  if (!ready) return <div className="container-r space-y-4 pb-24 pt-28"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-[26rem] w-full rounded-3xl" /></div>;
  if (!ride) return (
    <div className="container-r pb-24 pt-32">
      <EmptyState title="We couldn't find that ride" body={`No ride with reference "${rideId}" exists. It may have been removed, or the link is incorrect.`} action={<Button asChild><Link to="/explore">Browse rides</Link></Button>} />
    </div>
  );

  return <RideBody ride={ride} />;
}

function useRideMatch(ride: Ride) {
  const q = Route.useSearch();
  const has = q.fromLng !== undefined && q.fromLat !== undefined && q.toLng !== undefined && q.toLat !== undefined;
  const [state, setState] = useState<{ status: "none" | "loading" | "ok" | "infeasible" | "error"; match?: RouteMatch }>({ status: "none" });
  useEffect(() => {
    if (!has || !routingAvailable()) { setState({ status: "none" }); return; }
    let live = true;
    setState({ status: "loading" });
    matchRide(ride, [q.fromLng!, q.fromLat!], [q.toLng!, q.toLat!])
      .then((m) => live && setState(m ? { status: "ok", match: m } : { status: "infeasible" }))
      .catch(() => live && setState({ status: "error" }));
    return () => { live = false; };
  }, [ride.id, ride.stops, has, q.fromLng, q.fromLat, q.toLng, q.toLat]);
  return { ...state, pickup: has ? ([q.fromLng!, q.fromLat!] as [number, number]) : undefined, drop: has ? ([q.toLng!, q.toLat!] as [number, number]) : undefined, from: q.from, to: q.to };
}

function RideBody({ ride }: { ride: Ride }) {
  const rm = useRideMatch(ride);
  const overlay = rm.match && rm.pickup && rm.drop ? { rideId: ride.id, match: rm.match, pickup: rm.pickup, drop: rm.drop } : undefined;
  const arr = addMinutes(ride.departure, ride.route.durationMin);
  return (
    <div className="pb-28 pt-[4.5rem]">
      <div className="container-r pt-6">
        <Link to="/explore" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Back to results</Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow text-coral">{prettyDate(ride.date)} · {ride.type === "local" ? "Local ride" : "Intercity"}</p>
            <h1 className="mt-2 text-[clamp(2.2rem,5vw,4rem)] font-normal leading-[1]">{ride.origin.name} <span className="text-forest">→</span> {ride.destination.name}</h1>
          </div>
          <DemoBadge>Demo ride · {ride.id}</DemoBadge>
        </div>
      </div>

      <div className="container-r mt-8 grid gap-8 lg:grid-cols-[1fr_24rem]">
        <div className="space-y-8">
          <MapPanel rides={[ride]} selectedId={ride.id} overlay={overlay} className="h-[22rem] md:h-[28rem]" />

          {rm.status !== "none" && (
            <section className="hairline-card p-6" aria-label="Your route match">
              <h2 className="text-xl">Your journey{rm.from && rm.to ? `: ${rm.from} → ${rm.to}` : ""}</h2>
              {rm.status === "loading" && <p className="mt-2 text-sm text-muted-foreground">Checking the road route…</p>}
              {rm.status === "error" && <p className="mt-2 text-sm text-muted-foreground">Route matching is unavailable right now. Ride details below are unchanged.</p>}
              {rm.status === "infeasible" && <p className="mt-2 text-sm text-muted-foreground">This ride doesn't pass close enough to your pickup or drop-off within the allowed detour.</p>}
              {rm.match && (
                <>
                  <MatchLine match={rm.match} />
                  <p className="mt-3 text-sm text-muted-foreground">
                    {rm.match.kind === "direct"
                      ? "Your pickup and drop-off are on the driver's route. Estimated score — not a guarantee."
                      : "Your pickup or drop-off is off the driver's planned stops. The driver must approve this arrangement — booking does not confirm it automatically."}
                  </p>
                </>
              )}
            </section>
          )}

          <section className="hairline-card p-6 md:p-8">
            <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
              <p className="font-display text-5xl">{ride.departure}</p>
              <p className="text-muted-foreground">{duration(ride.route.durationMin)} · ~{ride.route.distanceKm} km {ride.route.isSample && <span className="text-xs">(estimated)</span>}</p>
              <p className="font-display text-5xl text-foreground/70">{arr.time}{arr.dayOffset > 0 && <sup className="text-base text-coral">+1</sup>}</p>
            </div>
            <ol className="relative mt-8 space-y-6 border-l-2 border-dashed border-forest/30 pl-7">
              {ride.stops.map((s, i) => (
                <motion.li key={s.location.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 * i }} className="relative">
                  <span className={`absolute -left-[2.05rem] top-1 size-3.5 rounded-full border-2 border-background ${s.kind === "dropoff" ? "bg-coral" : "bg-forest"}`} />
                  <p className="flex gap-3"><span className="w-12 font-bold tabular-nums">{s.time}</span><span className="font-semibold">{s.location.name}</span><span className="text-xs uppercase tracking-wider text-muted-foreground">{s.kind}</span></p>
                  {s.note && <p className="ml-[3.75rem] text-sm text-muted-foreground">{s.note}</p>}
                </motion.li>
              ))}
            </ol>
          </section>

          <DriverSection ride={ride} />

          <section className="hairline-card p-6 md:p-8">
            <h2 className="text-2xl">Ride preferences</h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              <Pref icon={<Briefcase />} t={`Luggage: ${ride.preferences.luggage}`} />
              <Pref icon={ride.preferences.smoking ? <Cigarette /> : <CigaretteOff />} t={ride.preferences.smoking ? "Smoking allowed" : "No smoking"} />
              <Pref icon={<Dog />} t={ride.preferences.pets ? "Pets welcome" : "No pets"} />
              <Pref icon={<Music />} t={ride.preferences.music ? "Music on board" : "Quiet ride"} />
              {ride.instantBooking && <Pref icon={<Zap />} t="Instant booking" />}
              {ride.preferences.maxTwoInBack && <Pref icon={<Check />} t="Max. 2 in the back" />}
            </ul>
          </section>
        </div>

        <aside><div className="sticky top-24"><BookingSummary key={ride.id} ride={ride} /></div></aside>
      </div>
    </div>
  );
}

function Pref({ icon, t }: { icon: React.ReactNode; t: string }) {
  return <li className="flex items-center gap-3 rounded-xl bg-secondary px-4 py-3 text-sm font-semibold capitalize [&_svg]:size-4 [&_svg]:text-forest">{icon}{t}</li>;
}

function DriverSection({ ride }: { ride: Ride }) {
  const d = ride.driver;
  return (
    <section className="hairline-card p-6 md:p-8">
      <div className="flex flex-wrap items-center gap-5">
        <img src={d.avatar} alt="" className="size-20 rounded-2xl object-cover" />
        <div className="flex-1">
          <h2 className="flex items-center gap-2 text-2xl">{d.name}{d.verified.id && <BadgeCheck className="size-5 text-forest" />}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><Star className="size-4 fill-coral text-coral" />{d.rating.toFixed(1)} · {d.tripsCompleted} trips · member since {d.memberSince}</p>
          {d.bio && <p className="mt-2 text-sm">{d.bio}</p>}
        </div>
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3 rounded-xl border border-border p-4">
          <Car className="size-5 text-forest" />
          <div className="text-sm"><p className="font-bold">{d.vehicle.make} {d.vehicle.model} · {d.vehicle.year}</p><p className="text-muted-foreground">{d.vehicle.color} · {d.vehicle.plate}</p></div>
        </div>
        <div className="rounded-xl border border-border p-4 text-sm">
          <p className="font-bold">Profile checks <span className="font-normal text-muted-foreground">(demo)</span></p>
          <p className="mt-1 text-muted-foreground">Email {d.verified.email ? "✓" : "—"} · Phone {d.verified.phone ? "✓" : "—"} · ID {d.verified.id ? "✓" : "—"}</p>
        </div>
      </div>
      {d.reviews.length > 0 && (
        <div className="mt-8">
          <h3 className="text-xl">Recent reviews</h3>
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {d.reviews.map((r) => (
              <li key={r.id} className="rounded-xl bg-secondary p-4 text-sm">
                <div className="flex items-center gap-2"><img src={r.avatar} alt="" className="size-7 rounded-full" /><span className="font-bold">{r.author}</span><span className="ml-auto flex items-center gap-0.5 text-xs"><Star className="size-3 fill-coral text-coral" />{r.rating}</span></div>
                <p className="mt-2 text-muted-foreground">"{r.text}"</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function BookingSummary({ ride }: { ride: Ride }) {
  const { seats: wantedSeats } = Route.useSearch();
  const navigate = useNavigate();
  const user = useDemo((s) => s.user);
  // Preserve the guest's seat selection across the login round-trip.
  const [seats, setSeats] = useState(wantedSeats ?? 1);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const cancelling = useRef(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const live = useDemo((s) => (booking ? s.bookings.find((b) => b.id === booking.id) : undefined));
  const own = !!user && ownsRide(ride, user.email);
  const departed = new Date(`${ride.date}T${ride.departure}:00`).getTime() <= Date.now();
  const unavailable = ride.status !== "scheduled" || ride.seatsAvailable === 0 || departed;
  const max = Math.max(1, ride.seatsAvailable);
  const subtotal = seats * ride.pricePerSeat;
  useEffect(() => { if (!booking) setSeats((n) => Math.min(n, max)); }, [max, booking]);

  const reserve = async () => {
    if (submitting.current || booking) return;
    setError(null);
    // Guests must authenticate before any booking is created. The ride id and
    // chosen seats travel in the redirect so the flow resumes here afterwards —
    // nothing is booked automatically on login.
    if (!user) {
      navigate({
        to: "/login",
        search: {
          redirect: `/ride/${ride.id}?seats=${seats}`,
          message: "Please log in or create an account to book your ride.",
        },
      });
      return;
    }
    if (unavailable || own) return setError("This ride is not accepting bookings.");
    if (!Number.isInteger(seats) || seats < 1 || seats > ride.seatsAvailable) return setError(`Only ${ride.seatsAvailable} seat(s) left on this ride.`);
    submitting.current = true;
    setBusy(true);
    try {
      const b = await bookingService.create(ride.id, seats);
      setBooking(b);
      toast.success(b.status === "confirmed" ? "Seat reserved (demo)" : "Request sent to driver (demo)");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Booking failed");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!booking || cancelling.current) return;
    cancelling.current = true;
    setCancelBusy(true);
    try {
      await bookingService.cancel(booking.id);
      setConfirmCancel(false);
      toast("Booking cancelled (demo)");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Cancellation failed"); }
    finally { cancelling.current = false; setCancelBusy(false); }
  };

  return (
    <div className="hairline-card overflow-hidden">
      <AnimatePresence mode="wait" initial={false}>
        {booking ? (
          <motion.div key="done" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="p-6">
            <div className={`grid size-12 place-items-center rounded-2xl ${live?.status === "cancelled" ? "bg-destructive/10 text-destructive" : "bg-lime text-forest-deep"}`}><Check className="size-6" /></div>
            <h2 className="mt-4 text-2xl">{live?.status === "cancelled" ? "Booking cancelled" : live?.status === "pending" ? "Request sent" : "You're going!"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{booking.rideSnapshot.origin.name} → {booking.rideSnapshot.destination.name} · {prettyDate(booking.rideSnapshot.date)} · {booking.rideSnapshot.departure}</p>
            <p className="mt-1 text-sm text-muted-foreground">{booking.seats} seat{booking.seats > 1 ? "s" : ""} · {inr(booking.total)} · {live?.status ?? booking.status} · demo only, no payment taken</p>
            <button onClick={() => { void navigator.clipboard?.writeText(booking.reference); toast("Reference copied"); }} className="mt-5 flex w-full items-center justify-between rounded-xl border border-dashed border-forest/40 bg-accent/50 px-4 py-3 text-left">
              <span><span className="eyebrow block text-muted-foreground">Demo booking reference</span><span className="font-mono font-bold">{booking.reference}</span></span>
              <Copy className="size-4 text-forest" />
            </button>
            <div className="mt-5 grid gap-2">
              <Button asChild><Link to="/dashboard">View in my trips</Link></Button>
              {(live?.status === "confirmed" || live?.status === "pending") && !departed && <Button variant="ghost" className="text-destructive" onClick={() => setConfirmCancel(true)}>Cancel booking</Button>}
            </div>
          </motion.div>
        ) : (
          <motion.div key="form" exit={{ opacity: 0 }} className="p-6">
            <div className="flex items-baseline justify-between">
              <p className="font-display text-4xl">{inr(ride.pricePerSeat)}</p>
              <p className="text-sm text-muted-foreground">per seat</p>
            </div>
            <p className="mt-1 text-sm font-semibold text-forest">{ride.seatsAvailable} of {ride.seatsTotal} seats available</p>
            <div className="mt-6"><PassengerSelector label="Seats" value={Math.min(seats, max)} onChange={(n) => { setSeats(n); setError(null); }} max={max} /></div>
            <dl className="mt-6 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">{seats} × {inr(ride.pricePerSeat)}</dt><dd className="font-semibold">{inr(subtotal)}</dd></div>
              <div className="flex justify-between border-t border-border pt-3 text-base"><dt className="font-bold">Total</dt><dd className="font-display text-2xl">{inr(subtotal)}</dd></div>
            </dl>
            {error && <p role="alert" className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">{error}</p>}
            {!user && !own && !unavailable && <div className="mt-4"><LoginRequiredNote text="You'll be asked to log in before anything is booked." /></div>}
            <Button size="xl" className="mt-6 w-full" disabled={busy || unavailable || own} onClick={reserve}>
              {own ? "This is your ride" : unavailable ? (ride.status === "cancelled" ? "Ride cancelled" : departed ? "Ride departed" : "Ride is full") : busy ? "Reserving…" : !user ? "Log in to book" : ride.instantBooking ? "Reserve seat" : "Request to book"}
            </Button>
            <p className="mt-3 text-center text-xs text-muted-foreground">No payment is taken. Demo booking only.</p>
          </motion.div>
        )}
      </AnimatePresence>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-normal">Cancel this booking?</DialogTitle>
            <DialogDescription>Your {booking?.seats} seat(s) will be released back to the driver. This can't be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmCancel(false)}>Keep booking</Button>
            <Button variant="destructive" disabled={cancelBusy} onClick={cancel}>{cancelBusy ? "Cancelling…" : "Yes, cancel"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
