import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Navigation, Phone, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MapPanel } from "@/components/map/MapPanel";
import { Skeleton } from "@/components/common/States";
import { rideService } from "@/services/rideService";
import { canTrack, locationFresh, trackingAvailable, trackingService } from "@/services/trackingService";
import { newClientId } from "@/services/chatService";
import { useDemo } from "@/store/demoStore";
import { useTripTracking } from "@/hooks/use-trip-tracking";
export const Route = createFileRoute("/trip/$bookingId")({
  head: () => ({ meta: [{ title: "Live trip & SOS — RAAHI" }, { name: "description", content: "Private RAAHI trip tracking and in-app emergency incident status." }, { property: "og:title", content: "Live trip & SOS — RAAHI" }, { property: "og:description", content: "Your private trip location and safety alerts." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }),
  component: () => <RequireAuth message="Sign in to see your trip."><TripPage /></RequireAuth>,
});
function TripPage() {
  const userId = useDemo((s) => s.user?.id);
  const { bookingId } = Route.useParams(); const qc = useQueryClient();
  const qkey = ["trip", bookingId];
  const trip = useQuery({ queryKey: qkey, queryFn: () => trackingService.get(bookingId), enabled: trackingAvailable(), refetchInterval: 10000, retry: false });
  const ride = useQuery({ queryKey: ["tracking-ride", trip.data?.rideId], queryFn: () => rideService.get(trip.data?.rideId || ""), enabled: !!trip.data?.rideId, retry: false });
  const refresh = () => { void qc.invalidateQueries({ queryKey: qkey }); };
  const live = useTripTracking(bookingId, trip.data?.status || "", trip.data?.myRole === "driver", refresh);
  const [, setClock] = useState(0);
  useEffect(() => { const t = setInterval(() => setClock((v) => v + 1), 5000); return () => clearInterval(t); }, []);
  const [mode, setMode] = useState<"start" | "end" | "sos" | "cancel" | null>(null);
  const [incidentId, setIncidentId] = useState(""); const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false);
  const requestId = useRef<string | null>(null);
  const [contact, setContact] = useState("");
  const contactValid = /^\+?[\d ()-]{7,32}$/.test(contact);
  const rides = useMemo(() => ride.data ? [ride.data] : [], [ride.data]);
  const location = canTrack(trip.data?.status || "") ? (live.location || trip.data?.location || null) : null;
  const fresh = locationFresh(location, Date.now());
  const submit = async () => {
    if (!mode || busy) return; setBusy(true);
    try {
      if (mode === "start") await trackingService.start(bookingId);
      if (mode === "end") await trackingService.end(bookingId);
      if (mode === "sos") { if (!requestId.current) requestId.current = newClientId(); await trackingService.sos(bookingId, requestId.current); requestId.current = null; }
      if (mode === "cancel") await trackingService.cancelSOS(incidentId, reason.trim());
      toast.success(mode === "sos" ? "In-app SOS alert recorded. Emergency services have NOT been contacted." : "Trip updated");
      setMode(null); setReason(""); refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };
  if (!trackingAvailable()) return <main className="container-r pb-16 pt-28"><h1 className="text-3xl">Trip tracking</h1><p className="mt-4">Live tracking and SOS need the RAAHI server. No demo GPS is shared.</p></main>;
  if (trip.isPending) return <main className="container-r pt-28"><Skeleton className="h-16" /><Skeleton className="mt-6 h-96" /></main>;
  if (!trip.data) return <main className="container-r pt-28"><h1 className="text-3xl">Trip unavailable</h1><p role="alert" className="my-4 text-destructive">{trip.error?.message}</p><Button onClick={() => void trip.refetch()}><RefreshCw />Retry</Button></main>;
  const t = trip.data, active = canTrack(t.status), driver = t.myRole === "driver";
  return <main className="container-r min-w-0 pb-20 pt-28">
    <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><p className="text-sm text-muted-foreground break-all">{t.reference}</p><h1 className="mt-1 text-3xl">{t.origin.name} → {t.destination.name}</h1><p className="mt-2 capitalize font-semibold text-primary">{t.status.replaceAll("_", " ")}</p></div><Button asChild variant="outline"><Link to={driver ? "/driver" : "/dashboard"}>My trips</Link></Button></div>
    <div className="mt-6 grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="min-w-0"><MapPanel rides={rides} selectedId={t.rideId} liveLocation={fresh ? location : null} className="h-[26rem] sm:h-[34rem]" />
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-muted-foreground"><span>{active ? `Connection: ${live.connection}` : "Location sharing stopped"}</span><span>{location ? `Last updated ${new Date(location.timestamp).toLocaleTimeString()}` : "Live driver location unavailable"}</span></div>
        {active && !fresh && <p role="status" className="mt-3 text-sm">Live location unavailable. Waiting for a fresh driver GPS update.</p>}
        {live.error && <p role="alert" className="mt-3 text-sm text-destructive">{live.error}</p>}
        {ride.isError && <p className="mt-3 text-sm text-destructive">The route could not load. <Button variant="link" onClick={() => void ride.refetch()}>Retry</Button></p>}
      </section>
      <aside className="min-w-0 space-y-6">
        {driver && <section className="space-y-3"><h2 className="text-xl">Trip controls</h2>{t.status === "confirmed" && <Button className="w-full" onClick={() => setMode("start")}><Navigation />Start trip</Button>}{active && <><Button className="w-full" variant="outline" onClick={() => live.setSharing(!live.sharing)}><Navigation />{live.sharing ? "Stop sharing GPS" : "Share my location"}</Button><Button className="w-full" onClick={() => setMode("end")}>End trip</Button></>}</section>}
        <section className="space-y-3 border-t pt-5"><h2 className="text-xl">Emergency help</h2><p className="text-sm text-muted-foreground">SOS alerts your trip participant and RAAHI admins only. Police, ambulance and other emergency services are NOT contacted.</p>{active && <Button variant="destructive" className="w-full" onClick={() => { requestId.current = null; setMode("sos"); }}><AlertTriangle />SOS — request help</Button>}<Button asChild variant="outline" className="w-full"><a href="tel:112"><Phone />Call 112 · India emergency</a></Button><p className="text-xs text-muted-foreground">Calling opens your phone dialler. You must place the call yourself. Outside India, call your local emergency number.</p><Label htmlFor="emergency-contact">Emergency contact number</Label><Input id="emergency-contact" type="tel" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Your trusted contact" maxLength={32} />{contactValid && <Button asChild variant="outline" className="w-full"><a href={`tel:${contact.replace(/[^+\d]/g, "")}`}><Phone />Call my contact</a></Button>}</section>
        {t.incidents.length > 0 && <section className="space-y-3 border-t pt-5"><h2 className="text-xl">SOS incidents</h2>{t.incidents.map((i) => <article key={i.id} className="rounded-lg border p-3"><p className="capitalize font-semibold">{i.status}</p><p className="text-xs text-muted-foreground">{new Date(i.createdAt).toLocaleString()}</p>{i.reason && <p className="mt-2 break-words text-sm">{i.reason}</p>}{["open", "acknowledged"].includes(i.status) && i.reporterId === userId && <Button variant="link" size="sm" onClick={() => { setIncidentId(i.id); setReason(""); setMode("cancel"); }}>Cancel my accidental alert</Button>}</article>)}</section>}
      </aside>
    </div>
    <Dialog open={!!mode} onOpenChange={(o) => { if (!o && !busy) setMode(null); }}><DialogContent><DialogHeader><DialogTitle>{mode === "sos" ? "Send an in-app SOS alert?" : mode === "cancel" ? "Cancel an accidental SOS?" : mode === "start" ? "Start this trip?" : "End this trip?"}</DialogTitle><DialogDescription>{mode === "sos" ? "Your trip participant and admins will receive an alert with the latest available driver location. Emergency services will NOT be contacted. Call 112 yourself if you need immediate emergency help." : mode === "cancel" ? "Your reason is recorded and participants and admins are notified." : mode === "end" ? "Location sharing stops immediately and this booking becomes completed." : "Location permission is requested only when you choose Share my location."}</DialogDescription></DialogHeader>{mode === "cancel" && <><Label htmlFor="cancel-sos-reason">Reason (10–300 characters)</Label><Textarea id="cancel-sos-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></>}<DialogFooter><Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Go back</Button><Button variant={mode === "sos" ? "destructive" : "default"} disabled={busy || (mode === "cancel" && reason.trim().length < 10)} onClick={() => void submit()}>{busy ? "Saving…" : mode === "sos" ? "Send SOS alert" : "Confirm"}</Button></DialogFooter></DialogContent></Dialog>
  </main>;
}
