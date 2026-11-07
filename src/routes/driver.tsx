import { createFileRoute, Link } from "@tanstack/react-router";
import { BadgeCheck, Car, Check, Pencil, Plus, Star, Users, Wallet, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ownsRide, useDemo } from "@/store/demoStore";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { AUTH_MESSAGES } from "@/lib/auth";
import { driverService } from "@/services/driverService";
import { DRIVERS } from "@/data/users";
import { StatusPill } from "@/components/trips/TripCard";
import { EmptyState, Skeleton, DemoBadge } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inr, prettyDate } from "@/lib/format";
import type { Ride } from "@/types";
import { UserAvatar } from "@/components/auth/UserAvatar";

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
  const rides = useMemo(() => allRides.filter((r) => user && ownsRide(r, user.email)), [allRides, user]);
  const allBookings = useDemo((s) => s.bookings);
  const [edit, setEdit] = useState<Ride | null>(null);
  const [cancel, setCancel] = useState<Ride | null>(null);
  const [price, setPrice] = useState(0);
  const [seats, setSeats] = useState(0);
  const [time, setTime] = useState("");

  if (!ready || !user) return <div className="container-r space-y-4 pb-24 pt-28"><Skeleton className="h-14 w-1/2" /><Skeleton className="h-40" /></div>;

  const myIds = new Set(rides.map((r) => r.id));
  const reqs = allBookings.filter((b) => myIds.has(b.rideId) && !b.mine);
  const pending = reqs.filter((b) => b.status === "pending");
  const confirmed = reqs.filter((b) => b.status === "confirmed");
  const active = rides.filter((r) => r.status === "scheduled");
  const history = rides.filter((r) => r.status !== "scheduled");
  const earnings = confirmed.reduce((s, b) => s + b.seats * b.rideSnapshot.pricePerSeat, 0);
  const vehicle = DRIVERS.find((d) => d.email === user.email)?.vehicle ?? rides[0]?.driver.vehicle;

  const respond = async (id: string, ok: boolean) => { await driverService.respond(id, ok); toast(ok ? "Passenger accepted (demo)" : "Request declined (demo)"); };

  return (
    <div className="pb-28 pt-[4.5rem]">
      <section className="border-b border-border bg-card">
        <div className="container-r flex flex-wrap items-center justify-between gap-6 py-10">
          <div className="flex items-center gap-5">
            <UserAvatar user={user} className="size-16 rounded-2xl" />
            <div>
              <p className="eyebrow text-coral">Driver workspace</p>
              <h1 className="mt-1 flex items-center gap-2 text-4xl font-normal">{user.name}{user.verified.id && <BadgeCheck className="size-6 text-forest" />}</h1>
              <p className="flex items-center gap-1 text-sm text-muted-foreground"><Star className="size-3.5 fill-coral text-coral" />{user.rating} · demo profile</p>
            </div>
          </div>
          <Button asChild size="lg"><Link to="/offer-ride"><Plus />Publish a ride</Link></Button>
        </div>
      </section>

      <div className="container-r mt-8">
        <div className="flex justify-end"><DemoBadge>Earnings & reservations are demo data</DemoBadge></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat icon={<Wallet />} label="Confirmed earnings" value={inr(earnings)} accent />
          <Stat icon={<Car />} label="Active rides" value={String(active.length)} />
          <Stat icon={<Users />} label="Passengers booked" value={String(confirmed.reduce((s, b) => s + b.seats, 0))} />
          <Stat icon={<Check />} label="Pending requests" value={String(pending.length)} />
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_22rem]">
          <div className="space-y-10">
            <section>
              <h2 className="text-3xl">Booking requests</h2>
              <div className="mt-4 space-y-3">
                {pending.length === 0 ? <p className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted-foreground">No pending requests. New ones will appear here.</p> : pending.map((b) => (
                  <div key={b.id} className="hairline-card flex flex-wrap items-center gap-4 p-4">
                    <div className="flex-1"><p className="font-bold">{b.passengerName} · {b.seats} seat{b.seats > 1 ? "s" : ""}</p><p className="text-sm text-muted-foreground">{b.rideSnapshot.origin.name} → {b.rideSnapshot.destination.name} · {prettyDate(b.rideSnapshot.date)}</p></div>
                    <Button size="sm" variant="outline" onClick={() => respond(b.id, false)}><X />Decline</Button>
                    <Button size="sm" onClick={() => respond(b.id, true)}><Check />Accept</Button>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h2 className="text-3xl">Published rides</h2>
              <div className="mt-4 space-y-3">
                {active.length === 0 ? <EmptyState title="No active rides" body="Publish a journey to start receiving passengers." action={<Button asChild><Link to="/offer-ride">Offer a ride</Link></Button>} /> : active.map((r) => {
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
                          <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setCancel(r)}>Cancel</Button>
                        </div>
                      </div>
                      <div className="mt-4 flex gap-1.5" aria-label="Seat map">
                        {Array.from({ length: r.seatsTotal }).map((_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < r.seatsTotal - r.seatsAvailable ? "bg-forest" : "bg-border"}`} />)}
                      </div>
                      {pax.length > 0 && <p className="mt-3 text-sm"><span className="font-bold">Passengers:</span> {pax.map((p) => `${p.passengerName} (${p.seats})`).join(", ")}</p>}
                    </article>
                  );
                })}
              </div>
            </section>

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
            <p className="mt-4 text-xs text-muted-foreground">Vehicle documents are not verified in this demo.</p>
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
              await driverService.updateRide(edit!.id, { pricePerSeat: price, seatsAvailable: seats, departure: time });
              setEdit(null); toast.success("Ride updated (demo)");
            }}>Save changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cancel} onOpenChange={(o) => !o && setCancel(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader><DialogTitle className="font-display text-2xl font-normal">Cancel this ride?</DialogTitle><DialogDescription>Passengers would be notified in a real app. The ride will disappear from discovery.{cancel && confirmed.filter((b) => b.rideId === cancel.id).length > 0 && ` This ride has ${confirmed.filter((b) => b.rideId === cancel.id).reduce((s, b) => s + b.seats, 0)} confirmed seat(s); their booking records are kept in history.`}</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancel(null)}>Keep ride</Button>
            <Button variant="destructive" onClick={async () => { await driverService.cancelRide(cancel!.id); setCancel(null); toast("Ride cancelled (demo)"); }}>Cancel ride</Button>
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
