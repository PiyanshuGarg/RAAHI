import { createFileRoute, Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Map as MapIcon, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Ride, RideSearch, RideType } from "@/types";
import { matchRides, rideService } from "@/services/rideService";
import { smartMatch } from "@/services/matchService";
import { routingAvailable, type LngLat } from "@/services/routingService";
import type { RouteMatch } from "@/lib/routeMatch";
import { findLocationByName } from "@/data/locations";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import { SearchPanel } from "@/components/search/SearchPanel";
import { RideCard } from "@/components/rides/RideCard";
import { FilterPanel } from "@/components/rides/FilterPanel";
import { applyFilters, DEFAULT_FILTERS, type Filters, type SortKey } from "@/components/rides/filters";
import { MapPanel } from "@/components/map/MapPanel";
import { EmptyState, ErrorState, RideCardSkeleton, DemoBadge } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { prettyDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const coord = (v: unknown, max: number) => { const n = Number(v); return v !== undefined && v !== "" && Number.isFinite(n) && Math.abs(n) <= max ? n : undefined; };

export const Route = createFileRoute("/explore")({
  validateSearch: (s: Record<string, unknown>): RideSearch => ({
    from: typeof s.from === "string" ? s.from : undefined,
    to: typeof s.to === "string" ? s.to : undefined,
    date: typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) ? s.date : undefined,
    seats: Number(s.seats) >= 1 && Number(s.seats) <= 6 ? Number(s.seats) : undefined,
    type: s.type === "local" || s.type === "intercity" ? (s.type as RideType) : undefined,
    fromLng: coord(s.fromLng, 180), fromLat: coord(s.fromLat, 90), toLng: coord(s.toLng, 180), toLat: coord(s.toLat, 90),
  }),
  head: () => ({
    meta: [
      { title: "Explore rides — RAAHI" },
      { name: "description", content: "Search and compare carpools and local rides by time, price, seats and driver rating." },
      { property: "og:title", content: "Explore rides — RAAHI" },
      { property: "og:description", content: "Find a seat on a ride heading your way." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Explore,
});

function Explore() {
  const search = Route.useSearch();
  const ready = useDemo((s) => s.ready);
  const allRides = useDemo((s) => s.rides);
  const [results, setResults] = useState<Ride[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>({ ...DEFAULT_FILTERS, minSeats: search.seats ?? 1 });
  const [sort, setSort] = useState<SortKey>("earliest");
  const [selected, setSelected] = useState<string | undefined>();
  const [sheet, setSheet] = useState(false);
  const [showMap, setShowMap] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    setResults(null);
    setError(null);
    // type is applied via the filter panel so users can toggle it after searching
    const { fromLng, fromLat, toLng, toLat, ...plain } = search;
    rideService.search({ ...plain, type: undefined, seats: undefined })
      .then((r) => live && setResults(r))
      .catch((e) => live && setError(e.message ?? "Could not load rides"));
    return () => { live = false; };
  }, [ready, search, allRides, retry]);

  // Smart route matching runs alongside the existing search and never blocks or replaces it.
  const pickup = useMemo<LngLat | undefined>(() => search.fromLng !== undefined && search.fromLat !== undefined ? [search.fromLng, search.fromLat] : search.from ? findLocationByName(search.from)?.coords : undefined, [search.fromLng, search.fromLat, search.from]);
  const drop = useMemo<LngLat | undefined>(() => search.toLng !== undefined && search.toLat !== undefined ? [search.toLng, search.toLat] : search.to ? findLocationByName(search.to)?.coords : undefined, [search.toLng, search.toLat, search.to]);
  const wantsSmart = Boolean(search.from && search.to);
  const smartOn = wantsSmart && routingAvailable() && Boolean(pickup && drop);
  const [smart, setSmart] = useState<{ status: "idle" | "loading" | "done" | "error"; matches: Map<string, RouteMatch>; rides: Ride[]; error?: string }>({ status: "idle", matches: new Map(), rides: [] });
  useEffect(() => {
    if (!ready || !smartOn || !pickup || !drop) { setSmart({ status: "idle", matches: new Map(), rides: [] }); return; }
    let live = true;
    setSmart((s) => ({ ...s, status: "loading" }));
    // Demo mode matches against the local store; real mode matches against the
    // rides the server returned for this search.
    const source = config.useMock ? allRides : (results ?? []);
    let candidates: Ride[] = [];
    try { candidates = matchRides(source, { date: search.date }); } catch { candidates = []; }
    smartMatch(candidates, pickup, drop)
      .then((r) => { if (live) { setSmart({ status: "done", matches: r.matches, rides: candidates.filter((c) => r.matches.has(c.id)), error: r.failed ? `${r.failed} ride(s) could not be route-checked` : undefined }); if (r.matches.size) setSort("match"); } })
      .catch((e) => live && setSmart({ status: "error", matches: new Map(), rides: [], error: e.message ?? "Route matching failed" }));
    return () => { live = false; };
  }, [ready, smartOn, pickup, drop, search.date, allRides, results, retry]);

  const merged = useMemo(() => {
    if (!results) return null;
    const ids = new Set(results.map((r) => r.id));
    return [...results, ...smart.rides.filter((r) => !ids.has(r.id))];
  }, [results, smart.rides]);

  useEffect(() => { setFilters((f) => ({ ...f, type: search.type ?? "any", minSeats: search.seats ?? 1 })); }, [search.type, search.seats]);

  const shown = useMemo(() => {
    if (!merged) return [];
    const out = applyFilters(merged, filters, sort);
    if (sort === "match") out.sort((a, b) => (smart.matches.get(b.id)?.score ?? -1) - (smart.matches.get(a.id)?.score ?? -1) || (a.date + a.departure).localeCompare(b.date + b.departure));
    return out;
  }, [merged, filters, sort, smart.matches]);
  const selectedMatch = selected ? smart.matches.get(selected) : undefined;
  const overlay = selectedMatch && pickup && drop ? { rideId: selected!, match: selectedMatch, pickup, drop } : undefined;
  useEffect(() => { if (shown.length && !shown.some((r) => r.id === selected)) setSelected(shown[0].id); }, [shown, selected]);

  const title = search.from || search.to ? `${search.from ?? "Anywhere"} → ${search.to ?? "Anywhere"}` : "All upcoming rides";

  return (
    <div className="pb-24 pt-[4.5rem]">
      <section className="border-b border-border bg-card">
        <div className="container-r py-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow text-coral">Ride discovery</p>
              <h1 className="mt-2 text-[clamp(2rem,4vw,3.2rem)] font-normal leading-tight">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {search.date ? prettyDate(search.date) : "Any date"} · {search.seats ?? 1} passenger{(search.seats ?? 1) > 1 ? "s" : ""}
              </p>
            </div>
            {config.useMock && <DemoBadge>Showing demo rides</DemoBadge>}
          </div>
          <SearchPanel key={JSON.stringify(search)} initial={search} compact className="mt-6 shadow-soft" />
        </div>
      </section>

      <div className="container-r mt-8 grid gap-8 lg:grid-cols-[17rem_1fr] xl:grid-cols-[17rem_1fr_26rem]">
        <aside className="hidden lg:block"><div className="sticky top-24"><FilterPanel value={filters} onChange={setFilters} count={shown.length} /></div></aside>

        <section aria-label="Results">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold" aria-live="polite">{merged ? `${shown.length} of ${merged.length} rides` : "Searching…"}</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setSheet(true)}><SlidersHorizontal />Filters</Button>
              <Button variant="outline" size="sm" className="xl:hidden" onClick={() => setShowMap((m) => !m)} aria-pressed={showMap}><MapIcon />Map</Button>
              <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
                <SelectTrigger className="h-8 w-[9.5rem] rounded-lg text-xs font-semibold" aria-label="Sort by"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="earliest">Earliest departure</SelectItem>
                  <SelectItem value="cheapest">Lowest price</SelectItem>
                  <SelectItem value="fastest">Shortest trip</SelectItem>
                  <SelectItem value="rating">Top rated driver</SelectItem>
                  {smart.matches.size > 0 && <SelectItem value="match">Best route match</SelectItem>}
                </SelectContent>
              </Select>
            </div>
          </div>

          {wantsSmart && <SmartNote status={smart.status} on={smartOn} hasCoords={Boolean(pickup && drop)} count={smart.matches.size} error={smart.error} />}

          {showMap && results && shown.length > 0 && <MapPanel rides={shown} selectedId={selected} overlay={overlay} className="mb-5 h-64 xl:hidden" />}

          {error ? (
            <ErrorState body={error} action={<Button onClick={() => setRetry((n) => n + 1)}>Try again</Button>} />
          ) : !results ? (
            <div className="space-y-4">{[0, 1, 2].map((i) => <RideCardSkeleton key={i} />)}</div>
          ) : merged && merged.length === 0 ? (
            <EmptyState title="No compatible rides found" body={smartOn && smart.status === "loading" ? "Still checking rides that pass along your route…" : "No ride on this date runs along your route within the allowed pickup, drop-off and detour limits. Try a different date or a nearby city."} action={<div className="flex gap-2"><Button asChild variant="outline"><Link to="/explore">See all rides</Link></Button><Button asChild><Link to="/offer-ride">Offer this ride</Link></Button></div>} />
          ) : shown.length === 0 ? (
            <EmptyState title="No rides match these filters" body="Loosen a filter or two to see more options." action={<Button onClick={() => setFilters(DEFAULT_FILTERS)}>Reset filters</Button>} />
          ) : (
            <motion.div className="space-y-4" initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }}>
              {shown.map((r) => (
                <motion.div key={r.id} variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0 } }}>
                  <RideCard ride={r} selected={r.id === selected} onSelect={() => setSelected(r.id)} match={smart.matches.get(r.id)} matchSearch={smart.matches.has(r.id) && pickup && drop ? { from: search.from, to: search.to, fromLng: pickup[0], fromLat: pickup[1], toLng: drop[0], toLat: drop[1] } : undefined} />
                </motion.div>
              ))}
            </motion.div>
          )}
          {results && shown.length > 0 && (
            <p className="mt-8 text-center text-sm text-muted-foreground">Not finding the right time? <Link to="/offer-ride" className="inline-flex items-center gap-1 font-bold text-forest">Publish your own ride <ArrowRight className="size-3.5" /></Link></p>
          )}
        </section>

        <aside className="hidden xl:block"><div className="sticky top-24"><MapPanel rides={shown} selectedId={selected} overlay={overlay} className="h-[calc(100vh-8rem)]" /></div></aside>
      </div>

      <AnimatePresence>
        {sheet && (
          <>
            <motion.div className="fixed inset-0 z-50 bg-charcoal/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(false)} />
            <motion.div role="dialog" aria-modal="true" aria-label="Filters" className="fixed inset-x-0 bottom-0 z-50 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-background p-6" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 30, stiffness: 300 }} onKeyDown={(e) => e.key === "Escape" && setSheet(false)}>
              <button aria-label="Close filters" className="absolute right-4 top-4 rounded-lg p-2 hover:bg-secondary" onClick={() => setSheet(false)}><X className="size-5" /></button>
              <FilterPanel value={filters} onChange={setFilters} count={shown.length} />
              <Button size="lg" className={cn("mt-6 w-full")} onClick={() => setSheet(false)}>Show {shown.length} rides</Button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

function SmartNote({ status, on, hasCoords, count, error }: { status: string; on: boolean; hasCoords: boolean; count: number; error?: string }) {
  let text: React.ReactNode;
  if (!routingAvailable()) text = <>Smart route matching is off: no road-routing provider is configured. Showing rides that list your cities as stops. Set <code className="rounded bg-card px-1">VITE_ORS_API_KEY</code> or <code className="rounded bg-card px-1">VITE_OSRM_BASE_URL</code> to enable it.</>;
  else if (!hasCoords) text = "Smart route matching needs map coordinates — pick both places from the suggestions.";
  else if (status === "loading") text = "Checking road routes for rides passing along your journey…";
  else if (status === "error") text = `Smart route matching unavailable (${error}). Showing regular results.`;
  else if (on && status === "done") text = `${count} ride${count === 1 ? "" : "s"} matched along real road routes. Match scores are estimates, not a guarantee.${error ? ` ${error}.` : ""}`;
  else return null;
  return <p role="status" className="mb-4 rounded-xl border border-border bg-secondary px-4 py-2.5 text-xs text-muted-foreground">{text}</p>;
}
