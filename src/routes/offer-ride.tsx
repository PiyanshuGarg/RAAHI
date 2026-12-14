import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, PartyPopper, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/store/demoStore";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { AUTH_MESSAGES } from "@/lib/auth";
import { rideService } from "@/services/rideService";
import { ApiError } from "@/lib/api";
import { config } from "@/lib/config";
import { suggestedFare } from "@/lib/geo";
import { roadRoute, routingProvider } from "@/services/routingService";
import { duration, inr, todayPlus } from "@/lib/format";
import { LocationInput } from "@/components/search/LocationInput";
import { DatePicker } from "@/components/search/DatePicker";
import { PassengerSelector } from "@/components/search/PassengerSelector";
import { MapPanel } from "@/components/map/MapPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { Location, Ride, RidePreferences, Route as RideRoute } from "@/types";
import { DRIVERS } from "@/data/users";
import { cn } from "@/lib/utils";
import { useDriverVerification } from "@/components/verification/VerificationStatus";

export const Route = createFileRoute("/offer-ride")({
  head: () => ({
    meta: [
      { title: "Offer a ride — RAAHI" },
      { name: "description", content: "Publish your journey, set a fair price per seat and share the road with passengers." },
      { property: "og:title", content: "Offer a ride — RAAHI" },
      { property: "og:description", content: "Turn your spare seats into shared journeys." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <RequireAuth role="driver" message={AUTH_MESSAGES.publish}>
      <OfferRide />
    </RequireAuth>
  ),
});

const STEPS = ["Route", "When", "Pickup & drop-off", "Vehicle & seats", "Price", "Review"];

interface Form {
  from: string; to: string; date: string; time: string; pickup: string; dropoff: string;
  origin?: Location; destination?: Location;
  make: string; model: string; color: string; plate: string; seats: number; price: number; prefs: RidePreferences;
}
const blank = (): Form => ({
  from: "", to: "", date: todayPlus(1), time: "08:00", pickup: "", dropoff: "",
  make: DRIVERS[0].vehicle.make, model: DRIVERS[0].vehicle.model, color: DRIVERS[0].vehicle.color, plate: "", seats: 3, price: 0,
  prefs: { pets: false, smoking: false, music: true, luggage: "medium", maxTwoInBack: true },
});

function OfferRide() {
  const verification = useDriverVerification();
  const ready = useDemo((s) => s.ready);
  const draft = useDemo((s) => s.offerDraft) as Partial<Form> | null;
  const saveDraft = useDemo((s) => s.saveDraft);
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [f, setF] = useState<Form>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [published, setPublished] = useState<Ride | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => { if (ready && draft) setF((x) => ({ ...x, ...draft })); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const o = f.origin;
  const d = f.destination;
  const routeKey = o && d ? JSON.stringify([o.coords, d.coords]) : "";
  const [calculation, setCalculation] = useState<{ key: string; route?: RideRoute; error?: string }>({ key: "" });
  const [routeRetry, setRouteRetry] = useState(0);
  const est = calculation.key === routeKey ? calculation.route : undefined;
  const routeError = calculation.key === routeKey ? calculation.error : undefined;
  const routeLoading = !!routeKey && !est && !routeError;
  useEffect(() => {
    if (!o || !d) return;
    let active = true;
    setCalculation({ key: routeKey });
    if (routingProvider() !== "ors") {
      setCalculation({ key: routeKey, error: "Driving route unavailable: OpenRouteService is not configured (VITE_ORS_API_KEY)." });
      return;
    }
    roadRoute([o.coords, d.coords]).then((route) => {
      if (active) setCalculation({ key: routeKey, route: { ...route, isSample: false } });
    }).catch((err: Error) => { if (active) setCalculation({ key: routeKey, error: err.message }); });
    return () => { active = false; };
  }, [routeKey, routeRetry]); // eslint-disable-line react-hooks/exhaustive-deps
  const fare = est ? suggestedFare(est.distanceKm) : null;
  useEffect(() => { if (fare && !f.price) setF((x) => ({ ...x, price: fare.suggested })); }, [fare?.suggested]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: "" })); };

  const validate = (s: number) => {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!o) e.from = "Choose a starting city from the list";
      if (!d) e.to = "Choose a destination from the list";
      if (o && d && o.id === d.id) e.to = "Destination must differ from origin";
      if (o && d && !est) e.route = routeError ?? "Wait for the driving route to finish calculating";
    }
    if (s === 1) {
      if (!f.date) e.date = "Pick a date";
      else if (f.date < todayPlus(0)) e.date = "Date can't be in the past";
      if (!/^\d{2}:\d{2}$/.test(f.time)) e.time = "Enter a time";
      else if (f.date && f.date >= todayPlus(0) && new Date(`${f.date}T${f.time}:00`).getTime() <= Date.now()) e.time = "Departure can't be in the past";
    }
    if (s === 2) {
      if (f.pickup.trim().length < 3) e.pickup = "Describe where passengers meet you (at least 3 characters)";
      else if (f.pickup.trim().length > 500) e.pickup = "Keep the pickup note under 500 characters";
      if (f.dropoff.trim().length < 3) e.dropoff = "Describe the drop-off point (at least 3 characters)";
      else if (f.dropoff.trim().length > 500) e.dropoff = "Keep the drop-off note under 500 characters";
    }
    if (s === 3) {
      if (!f.make.trim()) e.make = "Required";
      if (!f.model.trim()) e.model = "Required";
      if (!/^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{3,4}$/i.test(f.plate.trim())) e.plate = "Use a format like CH 01 AB 1234";
    }
    if (s === 4 && fare && (f.price < 50 || f.price > fare.high + 400)) e.price = "Keep the price within the suggested range";
    setErrors(e);
    return !Object.keys(e).length;
  };

  const go = (n: number) => {
    if (n > step && !validate(step)) return;
    setDir(n > step ? 1 : -1);
    setStep(n);
  };

  const publish = async () => {
    if (inFlight.current) return; // duplicate-submit guard (faster than the disabled re-render)
    const firstInvalid = [0, 1, 2, 3, 4].find((s) => !validate(s));
    if (firstInvalid !== undefined) { setStep(firstInvalid); toast.error("Please fix the highlighted fields."); return; }
    if (!o || !d || !est) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const ride = await rideService.publish({
        originId: o.id, destinationId: d.id, origin: o, destination: d, route: est, date: f.date, departure: f.time, pickupNote: f.pickup.trim(), dropoffNote: f.dropoff.trim(),
        vehicle: { make: f.make, model: f.model, color: f.color, year: 2023, plate: f.plate.toUpperCase(), seats: f.seats + 1 },
        seats: f.seats, pricePerSeat: f.price, preferences: f.prefs,
      });
      setPublished(ride);
      toast.success(config.useMock ? "Ride published (demo)." : "Ride saved to your RAAHI account.");
    } catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(0, "Something went wrong. Please try again.");
      const fieldErrors = (e.body as { errors?: Record<string, string> } | undefined)?.errors;
      if (fieldErrors && typeof fieldErrors === "object") {
        // Map backend field names onto this form's fields so messages show inline.
        const map: Record<string, string> = { pickupNote: "pickup", dropoffNote: "dropoff", origin: "from", destination: "to", departure: "time", pricePerSeat: "price", seatsTotal: "seats" };
        setErrors((prev) => ({ ...prev, ...Object.fromEntries(Object.entries(fieldErrors).map(([k, v]) => [map[k] ?? k, v])) }));
      }
      toast.error(e.message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  if (!config.useMock && (verification.isPending || verification.error || verification.data?.status !== "approved")) return (
    <div className="container-r pb-24 pt-28"><h1 className="text-4xl">Driver verification required</h1>
      <p className="mt-4 text-muted-foreground">{verification.isPending ? "Loading verification…" : verification.error ? verification.error.message : verification.data?.status === "pending" ? "Your application is pending admin review. You can publish after approval." : verification.data?.status === "rejected" ? "Your application was rejected. Submit corrected documents for review." : "Submit your driving licence and vehicle RC before publishing a ride."}</p>
      <div className="mt-6 flex flex-wrap gap-3"><Button asChild><Link to="/driver/verification">Driver verification</Link></Button>{verification.error && <Button variant="outline" onClick={() => void verification.refetch()}>Try again</Button>}</div>
    </div>
  );

  if (published) return (
    <div className="container-r grid min-h-[80vh] place-items-center pb-24 pt-28">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="max-w-lg text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-lime text-forest-deep"><PartyPopper className="size-7" /></div>
        <h1 className="mt-6 text-5xl font-normal">Your ride is live.</h1>
        <p className="mt-3 text-muted-foreground">{published.origin.name} → {published.destination.name} on {published.date} at {published.departure}. {config.useMock ? "It now appears in ride discovery for this browser (demo)." : "It's saved to your RAAHI account."}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {config.useMock && <Button asChild size="lg"><Link to="/ride/$rideId" params={{ rideId: published.id }}>View ride</Link></Button>}
          <Button asChild size="lg" variant="outline"><Link to="/driver">Driver workspace</Link></Button>
          <Button size="lg" variant="ghost" onClick={() => { setPublished(null); setF(blank()); setStep(0); }}>Offer another</Button>
        </div>
      </motion.div>
    </div>
  );

  const previewRide = est && o && d ? ([{ id: "preview", origin: o, destination: d, route: est } as unknown as Ride]) : [];

  return (
    <div className="pb-28 pt-[4.5rem]">
      <div className="container-r pt-10">
        <p className="eyebrow text-coral">Offer a ride</p>
        <h1 className="mt-2 text-[clamp(2.2rem,5vw,4rem)] font-normal leading-[1]">Share the road, <em className="italic text-forest">split the cost.</em></h1>

        <ol className="mt-10 grid grid-cols-6 gap-2" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button type="button" onClick={() => i < step && go(i)} disabled={i > step} className="w-full text-left">
                <div className="h-1.5 overflow-hidden rounded-full bg-border"><motion.div className="h-full bg-forest" initial={false} animate={{ width: i <= step ? "100%" : "0%" }} transition={{ duration: 0.4 }} /></div>
                <span className={cn("mt-2 hidden text-xs font-bold md:block", i === step ? "text-foreground" : "text-muted-foreground")}>{i + 1}. {s}</span>
              </button>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-sm font-semibold md:hidden">Step {step + 1} of 6 · {STEPS[step]}</p>
      </div>

      <div className="container-r mt-8 grid gap-8 lg:grid-cols-[1fr_26rem]">
        <section className="hairline-card relative overflow-hidden p-6 md:p-10">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div key={step} custom={dir} initial={{ opacity: 0, x: 24 * dir }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 * dir }} transition={{ duration: 0.28 }} className="min-h-[18rem] space-y-5">
              {step === 0 && (<>
                <h2 className="text-3xl">Where are you driving?</h2>
                <LocationInput label="Leaving from" value={f.from} onChange={(v) => { set("from", v); set("origin", undefined); }} onSelect={(l) => set("origin", l)} error={errors.from} placeholder="Chandigarh" />
                <LocationInput label="Going to" value={f.to} onChange={(v) => { set("to", v); set("destination", undefined); }} onSelect={(l) => set("destination", l)} error={errors.to} placeholder="Manali" />
                {routeLoading && <p role="status" className="text-sm text-muted-foreground">Calculating driving route…</p>}
                {routeError && <div role="alert" className="text-sm text-destructive">{routeError}<Button variant="ghost" size="sm" onClick={() => setRouteRetry((n) => n + 1)}>Retry route</Button></div>}
                {errors.route && <p className="text-sm text-destructive">{errors.route}</p>}
                {est && <p role="status" className="text-sm text-muted-foreground">Road distance {est.distanceKm.toFixed(1)} km · Estimated drive {duration(Math.round(est.durationMin))}</p>}
              </>)}
              {step === 1 && (<>
                <h2 className="text-3xl">When do you leave?</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <DatePicker label="Departure date" value={f.date} onChange={(v) => set("date", v)} error={errors.date} />
                  <Field label="Departure time" error={errors.time}><Input type="time" value={f.time} onChange={(e) => set("time", e.target.value)} className="h-12 rounded-xl" /></Field>
                </div>
              </>)}
              {step === 2 && (<>
                <h2 className="text-3xl">Pickup and drop-off</h2>
                <Field label={`Pickup point in ${o?.name ?? "origin"}`} error={errors.pickup}><Input value={f.pickup} onChange={(e) => set("pickup", e.target.value)} placeholder="e.g. Sector 17 bus stand, gate 2" className="h-12 rounded-xl" /></Field>
                <Field label={`Drop-off point in ${d?.name ?? "destination"}`} error={errors.dropoff}><Input value={f.dropoff} onChange={(e) => set("dropoff", e.target.value)} placeholder="e.g. Kashmere Gate ISBT" className="h-12 rounded-xl" /></Field>
              </>)}
              {step === 3 && (<>
                <h2 className="text-3xl">Your vehicle</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Make" error={errors.make}><Input value={f.make} onChange={(e) => set("make", e.target.value)} className="h-12 rounded-xl" /></Field>
                  <Field label="Model" error={errors.model}><Input value={f.model} onChange={(e) => set("model", e.target.value)} className="h-12 rounded-xl" /></Field>
                  <Field label="Colour"><Input value={f.color} onChange={(e) => set("color", e.target.value)} className="h-12 rounded-xl" /></Field>
                  <Field label="Number plate" error={errors.plate}><Input value={f.plate} onChange={(e) => set("plate", e.target.value)} placeholder="CH 01 AB 1234" className="h-12 rounded-xl uppercase" /></Field>
                </div>
                <PassengerSelector label="Seats to offer" value={f.seats} onChange={(n) => set("seats", n)} max={6} />
                <div className="grid gap-3 sm:grid-cols-2">
                  {([["pets", "Pets allowed"], ["smoking", "Smoking allowed"], ["music", "Music on board"], ["maxTwoInBack", "Max. 2 in the back"]] as const).map(([k, l]) => (
                    <label key={k} className="flex items-center justify-between rounded-xl border border-border px-4 py-3 text-sm font-semibold">{l}<Switch checked={f.prefs[k]} onCheckedChange={(c) => set("prefs", { ...f.prefs, [k]: c })} /></label>
                  ))}
                </div>
              </>)}
              {step === 4 && fare && (<>
                <h2 className="text-3xl">Set your price per seat</h2>
                <p className="font-display text-6xl">{inr(f.price)}</p>
                <Slider min={50} max={fare.high + 400} step={10} value={[f.price]} onValueChange={([v]) => set("price", v)} aria-label="Price per seat" />
                <div className="rounded-xl bg-accent/60 p-4 text-sm">
                  <p className="font-bold text-forest">Fare guidance</p>
                  <p className="mt-1 text-muted-foreground">For {est?.distanceKm.toFixed(1)} km we suggest {inr(fare.low)} – {inr(fare.high)}. Recommended: <Button type="button" variant="link" onClick={() => set("price", fare.suggested)}>{inr(fare.suggested)}</Button></p>
                  <p className="mt-2 text-muted-foreground">With {f.seats} seats filled you'd receive about <span className="font-bold text-foreground">{inr(f.price * f.seats)}</span> (demo estimate).</p>
                </div>
                {errors.price && <p className="text-sm text-destructive">{errors.price}</p>}
              </>)}
              {step === 5 && (<>
                <h2 className="text-3xl">Review & publish</h2>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  {[["Route", `${o?.name} → ${d?.name}`], ["Departure", `${f.date} at ${f.time}`], ["Pickup", f.pickup], ["Drop-off", f.dropoff], ["Vehicle", `${f.make} ${f.model} · ${f.plate.toUpperCase()}`], ["Seats & price", `${f.seats} seats · ${inr(f.price)} each`]].map(([k, v]) => (
                    <div key={k} className="rounded-xl bg-secondary p-4"><dt className="eyebrow text-muted-foreground">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>
                  ))}
                </dl>
              </>)}
            </motion.div>
          </AnimatePresence>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6">
            <div className="flex gap-2">
              {step > 0 && <Button variant="outline" onClick={() => go(step - 1)}><ArrowLeft />Back</Button>}
              <Button variant="ghost" onClick={() => { saveDraft(f as never); toast.success("Draft saved in this browser"); }}><Save />Save draft</Button>
            </div>
            {step < 5 ? (
              <Button size="lg" disabled={step === 0 && routeLoading} onClick={() => go(step + 1)}>Continue <ArrowRight className="transition-transform group-hover/btn:translate-x-1" /></Button>
            ) : (
              <Button size="lg" disabled={busy} onClick={publish}><Check />{busy ? "Publishing…" : "Publish ride"}</Button>
            )}
          </div>
        </section>

        <aside className="space-y-4">
          <div className="sticky top-24 space-y-4">
            {previewRide.length ? <MapPanel rides={previewRide} selectedId="preview" className="h-80" /> : (
              <div className="grid h-80 place-items-center rounded-3xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">Choose your route to see a map preview.</div>
            )}
            <button type="button" className="w-full text-center text-xs text-muted-foreground hover:text-foreground" onClick={() => navigate({ to: "/driver" })}>Go to driver workspace →</button>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label className="eyebrow text-muted-foreground">{label}</Label>
      <div className="mt-1.5">{children}</div>
      {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
