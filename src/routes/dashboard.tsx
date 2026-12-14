import { PaymentHistory } from "@/components/payments/PaymentHistory";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { MapPin, Plus, Ticket, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { config } from "@/lib/config";
import type { Booking } from "@/types";
import { toast } from "sonner";
import { useDemo } from "@/store/demoStore";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { AUTH_MESSAGES } from "@/lib/auth";
import { bookingService } from "@/services/bookingService";
import { TrackingLink } from "@/components/trips/TrackingLink";
import { RateDriver } from "@/components/ratings/RateDriver";
import { TripCard } from "@/components/trips/TripCard";
import { chatAvailable, chatEligible } from "@/services/chatService";
import { EmptyState, Skeleton, DemoBadge } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { LOCATIONS } from "@/data/locations";
import { todayPlus } from "@/lib/format";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "My trips — RAAHI" },
      { name: "description", content: "Your upcoming journeys, bookings, past trips and saved places on RAAHI." },
      { property: "og:title", content: "My trips — RAAHI" },
      { property: "og:description", content: "Your personal RAAHI travel hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth message={AUTH_MESSAGES.dashboard}>
      <Dashboard />
    </RequireAuth>
  ),
});

function Dashboard() {
  const ready = useDemo((s) => s.ready);
  const user = useDemo((s) => s.user);
  const allBookings = useDemo((s) => s.bookings);
  // Real mode: bookings come only from GET /api/bookings/my.
  const [realBookings, setRealBookings] = useState<Booking[] | null>(null);
  const [realError, setRealError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (config.useMock || !ready || !user) return;
    let alive = true;
    setRealError(null);
    bookingService.mine()
      .then((list) => alive && setRealBookings(list))
      .catch((e) => alive && setRealError(e instanceof Error ? e.message : "Could not load your bookings."));
    return () => { alive = false; };
  }, [ready, user, reload]);
  const bookings = useMemo(
    () => (config.useMock ? allBookings.filter((b) => b.mine) : (realBookings ?? [])),
    [allBookings, realBookings],
  );
  const places = useDemo((s) => s.savedPlaces);
  const { addPlace, removePlace } = useDemo.getState();
  const navigate = useNavigate();
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const cancelling = useRef(false);
  const cancelBooking = async () => {
    if (!cancelId || cancelling.current) return;
    cancelling.current = true;
    setCancelBusy(true);
    try { await bookingService.cancel(cancelId); setCancelId(null); toast(config.useMock ? "Booking cancelled (demo)" : "Booking cancelled"); setReload((n) => n + 1); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Cancellation failed"); }
    finally { cancelling.current = false; setCancelBusy(false); }
  };
  const [label, setLabel] = useState("");
  const [loc, setLoc] = useState(LOCATIONS[2].id);

  const today = todayPlus(0);
  const upcoming = bookings.filter((b) => b.status !== "cancelled" && b.status !== "rejected" && b.status !== "completed" && b.rideSnapshot.date >= today);
  const past = bookings.filter((b) => b.status === "completed" || b.status === "cancelled" || b.status === "rejected" || b.rideSnapshot.date < today);

  if (!ready) return <div className="container-r space-y-4 pb-24 pt-28"><Skeleton className="h-14 w-1/2" /><Skeleton className="h-28" /><Skeleton className="h-28" /></div>;

  return (
    <div className="pb-28 pt-[4.5rem]">
      <section className="bg-forest text-forest-foreground">
        <div className="container-r flex flex-wrap items-end justify-between gap-6 py-12">
          <div>
            <p className="eyebrow text-lime">Travel hub</p>
            <h1 className="mt-2 text-[clamp(2.2rem,5vw,3.8rem)] font-normal leading-none">Hello, {user?.name.split(" ")[0] ?? "traveller"}.</h1>
            <p className="mt-2 text-forest-foreground/70">{upcoming.length ? `${upcoming.length} journey${upcoming.length > 1 ? "s" : ""} coming up.` : "No upcoming journeys yet."}</p>
          </div>
          <div className="flex gap-2">
            {!user && <Button asChild variant="glass"><Link to="/login">Sign in</Link></Button>}
            <Button asChild variant="lime"><Link to="/explore">Find a ride</Link></Button>
          </div>
        </div>
      </section>

      <div className="container-r mt-10 grid gap-10 lg:grid-cols-[1fr_20rem]">
        <Tabs defaultValue="upcoming">
          <div className="flex items-center justify-between gap-3">
            <TabsList className="rounded-xl"><TabsTrigger value="upcoming" className="rounded-lg">Upcoming ({upcoming.length})</TabsTrigger><TabsTrigger value="past" className="rounded-lg">Past ({past.length})</TabsTrigger>{!config.useMock && user?.role === "passenger" && <TabsTrigger value="payments" className="rounded-lg">Payments</TabsTrigger>}</TabsList>
            {config.useMock && <DemoBadge className="hidden sm:inline-flex">Local demo</DemoBadge>}
          </div>
          <TabsContent value="upcoming" className="mt-6">
            {realError ? (
              <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
                {realError} <Button size="sm" variant="outline" className="ml-2" onClick={() => setReload((n) => n + 1)}>Retry</Button>
              </div>
            ) : !config.useMock && !realBookings ? (
              <div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-28" /></div>
            ) : upcoming.length === 0 ? (
              <EmptyState icon={<Ticket className="size-6" />} title="Your first journey awaits" body="Book a seat on a shared ride and it will appear here with its status and reference." action={<Button asChild><Link to="/explore">Explore rides</Link></Button>} />
            ) : (
              <ol className="relative space-y-4 border-l-2 border-dashed border-forest/20 pl-6">
                {upcoming.map((b) => (
                  <li key={b.id} className="relative">
                    <span className="absolute -left-[1.95rem] top-8 size-3 rounded-full bg-forest" />
                    <TripCard b={b} actions={<>
                      <Button asChild size="sm" variant="outline"><Link to="/ride/$rideId" params={{ rideId: b.rideId }}>Details</Link></Button>
                      <TrackingLink bookingId={b.id} status={b.status} />
                      {chatAvailable() && chatEligible(b.status) && <Button asChild size="sm"><Link to="/messages" search={{ booking: b.id }}>Chat</Link></Button>}
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setCancelId(b.id)}>Cancel</Button>
                    </>} />
                  </li>
                ))}
              </ol>
            )}
          </TabsContent>
          <TabsContent value="past" className="mt-6 space-y-4">
            {past.length === 0 ? <EmptyState title="No past trips" body="Completed and cancelled journeys will show here." /> : past.map((b) => (
              <TripCard key={b.id} b={b} actions={<><TrackingLink bookingId={b.id} status={b.status} />{!config.useMock && b.status === "completed" && <RateDriver booking={b} />}{chatAvailable() && b.status === "completed" && <Button asChild size="sm" variant="ghost"><Link to="/messages" search={{ booking: b.id }}>Chat history</Link></Button>}<Button size="sm" variant="outline" onClick={() => navigate({ to: "/explore", search: { from: b.rideSnapshot.origin.name, to: b.rideSnapshot.destination.name } })}>Rebook</Button></>} />
            ))}
          </TabsContent>
          {!config.useMock && user?.role === "passenger" && <TabsContent value="payments" className="mt-6"><PaymentHistory reload={reload}/></TabsContent>}
        </Tabs>

        <aside className="space-y-6">
          <div className="hairline-card p-6">
            <h2 className="text-xl">Saved places</h2>
            <ul className="mt-4 space-y-2">
              {places.map((p) => (
                <li key={p.id} className="flex items-center gap-3 rounded-xl bg-secondary px-3 py-2.5 text-sm">
                  <MapPin className="size-4 text-forest" /><span className="font-bold">{p.label}</span><span className="text-muted-foreground">{p.location.name}</span>
                  <button aria-label={`Remove ${p.label}`} onClick={() => removePlace(p.id)} className="ml-auto text-muted-foreground hover:text-destructive"><Trash2 className="size-4" /></button>
                </li>
              ))}
            </ul>
            <form className="mt-4 space-y-2" onSubmit={(e) => { e.preventDefault(); if (!label.trim()) return toast.error("Give the place a name"); addPlace(label.trim(), loc); setLabel(""); }}>
              <Input placeholder="Label, e.g. Grandma's" value={label} onChange={(e) => setLabel(e.target.value)} className="rounded-xl" />
              <div className="flex gap-2">
                <Select value={loc} onValueChange={setLoc}><SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger><SelectContent>{LOCATIONS.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}</SelectContent></Select>
                <Button type="submit" size="icon" aria-label="Add place"><Plus /></Button>
              </div>
            </form>
          </div>
          <div className="hairline-card p-6">
            <h2 className="text-xl">Profile & preferences</h2>
            <p className="mt-2 text-sm text-muted-foreground">Manage your details, ride preferences and privacy.</p>
            <Button asChild variant="outline" className="mt-4 w-full"><Link to="/profile">Open profile</Link></Button>
          </div>
        </aside>
      </div>

      <Dialog open={!!cancelId} onOpenChange={(o) => !o && setCancelId(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader><DialogTitle className="font-display text-2xl font-normal">Cancel this booking?</DialogTitle><DialogDescription>Your seats go back to the driver. This can't be undone.</DialogDescription></DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelId(null)}>Keep it</Button>
            <Button variant="destructive" disabled={cancelBusy} onClick={cancelBooking}>{cancelBusy ? "Cancelling…" : "Yes, cancel"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
