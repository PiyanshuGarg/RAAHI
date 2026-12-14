import { PaymentHistory } from "@/components/payments/PaymentHistory";
import { PaymentLabel } from "@/components/payments/PaymentControls";
import { createFileRoute, Link } from "@tanstack/react-router";
import { BadgeCheck, Car, Check, Pencil, Plus, Star, Users, Wallet, X, MessageCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { config } from "@/lib/config";
import { ownsRide, useDemo } from "@/store/demoStore";
import { TrackingLink } from "@/components/trips/TrackingLink";
import { chatAvailable } from "@/services/chatService";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { AUTH_MESSAGES } from "@/lib/auth";
import { completeRide, driverService, hasDeparted } from "@/services/driverService";
import { RatingBadge } from "@/components/ratings/RatingBadge";
import { DriverReviews } from "@/components/ratings/DriverReviews";
import { DRIVERS } from "@/data/users";
import { StatusPill } from "@/components/trips/TripCard";
import { EmptyState, Skeleton, DemoBadge } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inr, prettyDate } from "@/lib/format";
import type { Booking, Ride } from "@/types";
import { driverRequests } from "@/services/bookingService";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { VerificationStatus } from "@/components/verification/VerificationStatus";

export const Route = createFileRoute("/driver")({
  head: () => ({
    meta: [
      { title: "Driver workspace — RAAHI" },
      { name: "description", content: "Manage published rides, booking requests, passengers and earnings on RAAHI." },
      { property: "og:title", content: "Driver workspace — RAAHI" },
      { property: "og:description", content: "Your rides, requests and earnings in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth role="driver" message={AUTH_MESSAGES.driver}>
      <DriverDash />
    </RequireAuth>
  ),
});

function DriverDash() {
  const ready = useDemo((s) => s.ready);
  const user = useDemo((s) => s.user);
  const allRides = useDemo((s) => s.rides);
  const allBookings = useDemo((s) => s.bookings);
  const [edit, setEdit] = useState<Ride | null>(null);
  const [cancel, setCancel] = useState<Ride | null>(null);
  const [price, setPrice] = useState(0);
  const [seats, setSeats] = useState(0);
  const [time, setTime] = useState("");

  // Real mode: the driver's rides come from MongoDB via GET /api/rides/my.
  const [realRides, setRealRides] = useState<Ride[] | null>(null);
  const [realError, setRealError] = useState<string | null>(null);
  const [realReqs, setRealReqs] = useState<Booking[]>([]);
  const [responding, setResponding] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [completing, setCompleting] = useState<string | null>(null);
  const markCompleted = async (r: Ride) => {
    if (completing) return;
    if (!window.confirm(`Mark ${r.origin.name} → ${r.destination.name} as completed? Confirmed passengers will be able to rate you.`)) return;
    setCompleting(r.id);
    try { const res = await completeRide(r.id); toast.success(`Ride completed · ${res.completedBookings} passenger(s) can now rate you`); setReload((n) => n + 1); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't complete this ride."); }
    finally { setCompleting(null); }
  };
  useEffect(() => {
    if (config.useMock || !ready || !user) return;
    let live = true;
    setRealRides(null);
    setRealError(null);
    Promise.all([driverService.myRides(), driverRequests()])
      .then(([r, b]) => { if (live) { setRealRides(r); setRealReqs(b); } })
      .catch((e) => live && setRealError(e.message ?? "Could not load your rides."));
    return () => { live = false; };
  }, [ready, user, reload]);

  const rides = useMemo(
    () => (config.useMock ? allRides.filter((r) => user && ownsRide(r, user.email)) : (realRides ?? [])),
    [allRides, realRides, user],
  );

  if (!ready || !user) return <div className="container-r space-y-4 pb-24 pt-28"><Skeleton className="h-14 w-1/2" /><Skeleton className="h-40" /></div>;

  // Real mode: requests come from GET /api/bookings/driver/requests.
  const myIds = new Set(rides.map((r) => r.id));
  const reqs = config.useMock ? allBookings.filter((b) => myIds.has(b.rideId) && !b.mine) : realReqs;
  const pending = reqs.filter((b) => b.status === "pending");
  const confirmed = reqs.filter((b) => b.status === "confirmed");
  const active = rides.filter((r) => r.status === "scheduled");
  const history = rides.filter((r) => r.status !== "scheduled");
  const earnings = config.useMock
    ? confirmed.reduce((s, b) => s + b.seats * b.rideSnapshot.pricePerSeat, 0)
    : confirmed.reduce((s, b) => s + b.total, 0);
  const vehicle = config.useMock
    ? (DRIVERS.find((d) => d.email === user.email)?.vehicle ?? rides[0]?.driver.vehicle)
    : (user as { vehicle?: Ride["driver"]["vehicle"] }).vehicle;

  const respond = async (id: string, ok: boolean) => {
    if (responding) return;
    setResponding(id);
    try {
      await driverService.respond(id, ok);
      if (config.useMock) toast(ok ? "Passenger accepted (demo)" : "Request declined (demo)");
      else { toast.success(ok ? "Request accepted — seats updated" : "Request declined"); setReload((n) => n + 1); }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update this request.");
      if (!config.useMock) setReload((n) => n + 1);
    } finally { setResponding(null); }
  };

  return (
    <div className="pb-28 pt-[4.5rem]">
      <section className="border-b border-border bg-card">
        <div className="container-r flex flex-wrap items-center justify-between gap-6 py-10">
          <div className="flex items-center gap-5">
            <UserAvatar user={user} className="size-16 rounded-2xl" />
            <div>
              <p className="eyebrow text-coral">Driver workspace</p>
              <h1 className="mt-1 flex items-center gap-2 text-4xl font-normal">{user.name}{user.verified.id && <BadgeCheck className="size-6 text-forest" />}</h1>
              <p className="flex items-center gap-1 text-sm text-muted-foreground">{config.useMock ? <><Star className="size-3.5 fill-coral text-coral" />{user.rating} · demo profile</> : <a href="#reviews" className="hover:underline"><RatingBadge average={user.rating} count={user.ratingCount} /></a>}</p>
            </div>
          </div>
          <Button asChild size="lg"><Link to="/offer-ride"><Plus />Publish a ride</Link></Button>
        </div>
      </section>

      <div className="container-r mt-8">
        <VerificationStatus />
        {config.useMock && <div className="flex justify-end"><DemoBadge>Earnings & reservations are demo data</DemoBadge></div>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat icon={<Wallet />} label={config.useMock ? "Confirmed earnings" : "Confirmed ride fares"} value={inr(earnings)} accent />
          <Stat icon={<Car />} label="Active rides" value={String(active.length)} />
          <Stat icon={<Users />} label="Passengers booked" value={String(confirmed.reduce((s, b) => s + b.seats, 0))} />
          <Stat icon={<Check />} label="Pending requests" value={String(pending.length)} />
        </div>
        {!config.useMock && (
          <p className="mt-3 rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs text-muted-foreground">
            Rides, requests and seat counts below are live data from your account. Confirmed fares are not driver payouts. See Passenger payments for payment status.
          </p>
        )}

        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-10">
            <section>
              <h2 className="text-3xl">Booking requests</h2>
              <div className="mt-4 space-y-3">
                {pending.length === 0 ? <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">{config.useMock ? "No pending requests. New ones will appear here." : "No pending requests. Passenger requests for your rides will appear here."}</p> : pending.map((b) => (
                  <div key={b.id} className="hairline-card flex flex-wrap items-center gap-4 p-4">
                    <div className="flex-1">
                      <p className="font-bold">{b.passengerName} · {b.seats} seat{b.seats > 1 ? "s" : ""}{!config.useMock && ` · ${inr(b.total)}`}</p>
                      <p className="text-sm text-muted-foreground">{b.rideSnapshot.origin.name} → {b.rideSnapshot.destination.name} · {prettyDate(b.rideSnapshot.date)} · {b.rideSnapshot.departure}</p>
                      {!config.useMock && <p className="text-xs text-muted-foreground"><span className="font-mono">{b.reference}</span> · requested {new Date(b.createdAt).toLocaleString()}{b.passenger?.rating ? ` · ★ ${b.passenger.rating}` : ""} · pending</p>}
                    {b.paymentMethod && b.paymentStatus && <PaymentLabel status={b.paymentStatus}/>}
                    </div>
                    <Button size="sm" variant="outline" disabled={!!responding} onClick={() => respond(b.id, false)}><X />Decline</Button>
                    <Button size="sm" disabled={!!responding || (b.paymentMethod === "online" && b.paymentStatus !== "paid")} onClick={() => respond(b.id, true)}><Check />{responding === b.id ? "Saving…" : "Accept"}</Button>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h2 className="text-3xl">Published rides</h2>
              <div className="mt-4 space-y-3">
                {!config.useMock && realError ? (
                  <div className="rounded-2xl border border-dashed border-border p-6 text-sm">
                    <p className="font-semibold">Couldn't load your rides</p>
                    <p className="mt-1 text-muted-foreground">{realError}</p>
                    <Button size="sm" variant="outline" className="mt-3" onClick={() => setReload((n) => n + 1)}>Try again</Button>
                  </div>
                ) : !config.useMock && !realRides ? (
                  <div className="space-y-3"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
                ) : active.length === 0 ? <EmptyState title="No active rides" body="Publish a journey to start receiving passengers." action={<Button asChild><Link to="/offer-ride">Offer a ride</Link></Button>} /> : active.map((r) => {
                  const pax = confirmed.filter((b) => b.rideId === r.id);
                  return (
                    <article key={r.id} className="hairline-card p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <StatusPill status={r.status} />
                          <Link to="/ride/$rideId" params={{ rideId: r.id }} className="mt-2 block font-display text-2xl hover:text-forest">{r.origin.name} → {r.destination.name}</Link>
                          <p className="text-sm text-muted-foreground">{prettyDate(r.date)} · {r.departure} · {inr(r.pricePerSeat)}/seat · {r.seatsAvailable}/{r.seatsTotal} seats free</p>
                        </div>
                        <div className="flex gap-2">
                          <Button size="sm" variant="outline" onClick={() => { setEdit(r); setPrice(r.pricePerSeat); setSeats(r.seatsAvailable); setTime(r.departure); }}><Pencil />Edit</Button>
                          {!config.useMock && hasDeparted(r) && (
                            <Button size="sm" variant="lime" disabled={completing === r.id} onClick={() => void markCompleted(r)}><Check />{completing === r.id ? "Saving…" : "Mark completed"}</Button>
                          )}
                          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setCancel(r)}>Cancel</Button>
                        </div>
                      </div>
                      <div className="mt-4 flex gap-1.5" aria-label="Seat map">
                        {Array.from({ length: r.seatsTotal }).map((_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < r.seatsTotal - r.seatsAvailable ? "bg-forest" : "bg-border"}`} />)}
                      </div>
                      {pax.length > 0 && (chatAvailable() ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span className="font-bold">Passengers:</span>
                          {pax.map((p) => <span key={p.id} className="flex flex-wrap gap-2"><TrackingLink bookingId={p.id} status={p.status} /><Button asChild size="sm" variant="outline" className="h-8"><Link to="/messages" search={{ booking: p.id }} aria-label={`Chat with ${p.passengerName}`}><MessageCircle />{p.passengerName} ({p.seats})</Link></Button></span>)}
                        </div>
                      ) : <p className="mt-3 text-sm"><span className="font-bold">Passengers:</span> {pax.map((p) => `${p.passengerName} (${p.seats})`).join(", ")}</p>)}
                    </article>
                  );
                })}
              </div>
            </section>

            {!config.useMock && <PaymentHistory driver reload={reload}/>}
            {!config.useMock && user.id && <section className="hairline-card p-6"><DriverReviews driverId={user.id} title="Your reviews" /></section>}

            {history.length > 0 && (
              <section>
                <h2 className="text-3xl">Trip history</h2>
                <ul className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
                  {history.map((r) => <li key={r.id} className="flex items-center justify-between p-4 text-sm"><span className="font-semibold">{r.origin.name} → {r.destination.name} · {prettyDate(r.date)}</span><StatusPill status={r.status} /></li>)}
                </ul>
              </section>
            )}
          </div>

          <aside className="hairline-card h-fit p-6">
            <h2 className="text-xl">Vehicle</h2>
            <Car className="mt-4 size-8 text-forest" />
            {vehicle ? <><p className="mt-2 font-display text-2xl">{vehicle.make} {vehicle.model}</p><p className="text-sm text-muted-foreground">{vehicle.color} · {vehicle.year} · {vehicle.plate}</p></> : <p className="mt-2 text-sm text-muted-foreground">Not added</p>}
            <p className="mt-4 text-xs text-muted-foreground">{config.useMock ? "Vehicle documents are not verified in this demo." : "See Driver verification for document approval status."}</p>
          </aside>
        </div>
      </div>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader><DialogTitle className="font-display text-2xl font-normal">Edit ride</DialogTitle><DialogDescription>{edit?.origin.name} → {edit?.destination.name}</DialogDescription></DialogHeader>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><Label>Price per seat (₹)</Label><Input type="number" min={50} value={price} onChange={(e) => setPrice(Number(e.target.value))} className="mt-1.5" /></div>
            <div><Label>Seats available</Label><Input type="number" min={0} max={edit?.seatsTotal} value={seats} onChange={(e) => setSeats(Number(e.target.value))} className="mt-1.5" /></div>
            <div><Label>Departure time</Label><Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1.5" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Close</Button>
            <Button onClick={async () => {
              if (price < 50) return toast.error("Minimum price is ₹50");
              if (seats < 0 || seats > (edit?.seatsTotal ?? 0)) return toast.error(`Seats must be 0–${edit?.seatsTotal}`);
              if (!/^\d{2}:\d{2}$/.test(time)) return toast.error("Enter a valid departure time");
              if (edit && new Date(`${edit.date}T${time}:00`).getTime() <= Date.now()) return toast.error("Departure can't be in the past");
              try {
                await driverService.updateRide(edit!.id, { pricePerSeat: price, seatsAvailable: seats, departure: time });
                setEdit(null);
                setReload((n) => n + 1);
                toast.success(config.useMock ? "Ride updated (demo)" : "Ride updated");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not update the ride.");
              }
            }}>Save changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cancel} onOpenChange={(o) => !o && setCancel(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader><DialogTitle className="font-display text-2xl font-normal">Cancel this ride?</DialogTitle><DialogDescription>Passengers would be notified in a real app. The ride will disappear from discovery.{cancel && confirmed.filter((b) => b.rideId === cancel.id).length > 0 && ` This ride has ${confirmed.filter((b) => b.rideId === cancel.id).reduce((s, b) => s + b.seats, 0)} confirmed seat(s); their booking records are kept in history.`}</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancel(null)}>Keep ride</Button>
            <Button variant="destructive" onClick={async () => {
              try {
                await driverService.cancelRide(cancel!.id);
                setCancel(null);
                setReload((n) => n + 1);
                toast(config.useMock ? "Ride cancelled (demo)" : "Ride cancelled");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not cancel the ride.");
              }
            }}>Cancel ride</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl p-5 [&_svg]:size-5 ${accent ? "bg-forest text-forest-foreground [&_svg]:text-lime" : "hairline-card [&_svg]:text-forest"}`}>
      {icon}
      <p className="mt-4 font-display text-4xl">{value}</p>
      <p className={`text-sm ${accent ? "text-forest-foreground/70" : "text-muted-foreground"}`}>{label}</p>
    </div>
  );
}
