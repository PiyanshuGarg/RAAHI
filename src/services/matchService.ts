import { haversineKm } from "@/lib/geo";
import { MATCHING } from "@/lib/matchingConfig";
import { evaluateMatch, projectOnLine, type RouteMatch } from "@/lib/routeMatch";
import { roadRoute, RoutingError, type LngLat } from "./routingService";
import type { Ride } from "@/types";

const ridePoints = (r: Ride): LngLat[] => (r.stops.length ? r.stops.map((s) => s.location.coords) : [r.origin.coords, r.destination.coords]);

/** Waypoints with pickup/drop-off inserted in travel order between the driver's stops. */
function detourPoints(points: LngLat[], driverLine: LngLat[], pickup: LngLat, drop: LngLat): LngLat[] {
  const along = (p: LngLat) => projectOnLine(driverLine, p).alongKm;
  const items = points.map((p, i) => ({ p, a: i === 0 ? -Infinity : i === points.length - 1 ? Infinity : along(p) }));
  items.push({ p: pickup, a: along(pickup) }, { p: drop, a: along(drop) + 1e-6 });
  return items.sort((x, y) => x.a - y.a).map((x) => x.p);
}

export interface SmartResult { matches: Map<string, RouteMatch>; tried: number; failed: number }

/** Evaluate one ride. Returns null when infeasible; throws RoutingError when the provider fails. */
export async function matchRide(ride: Ride, pickup: LngLat, drop: LngLat): Promise<RouteMatch | null> {
  const points = ridePoints(ride);
  const [driver, passenger] = await Promise.all([roadRoute(points), roadRoute([pickup, drop])]);
  const first = evaluateMatch({ driver, passenger, pickup, drop, cfg: { ...MATCHING, maxDetourKm: Infinity, maxDetourRatio: Infinity } });
  if (!first.ok) return null;
  const detoured = await roadRoute(detourPoints(points, driver.geometry, pickup, drop));
  const res = evaluateMatch({ driver, passenger, detoured, pickup, drop });
  return res.ok ? res.match : null;
}

/** Straight-line check used ONLY to skip rides that cannot possibly be near; decisions use road routes. */
const plausible = (r: Ride, p: LngLat, d: LngLat) => {
  const pts = ridePoints(r);
  const near = (x: LngLat) => pts.some((s, i) => haversineKm(s, x) < MATCHING.prefilterKm || (i > 0 && haversineKm(pts[i - 1], x) + haversineKm(s, x) < haversineKm(pts[i - 1], s) + MATCHING.prefilterKm));
  return near(p) && near(d);
};

export async function smartMatch(candidates: Ride[], pickup: LngLat, drop: LngLat): Promise<SmartResult> {
  const list = candidates.filter((r) => plausible(r, pickup, drop)).slice(0, MATCHING.maxCandidates);
  const matches = new Map<string, RouteMatch>();
  let failed = 0;
  const settled = await Promise.allSettled(list.map((r) => matchRide(r, pickup, drop)));
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") { if (s.value) matches.set(list[i].id, s.value); }
    else if (s.reason instanceof RoutingError && s.reason.code === "not_configured") throw s.reason;
    else failed++;
  });
  if (list.length && failed === list.length) throw new RoutingError("provider", "Route matching is unavailable right now");
  return { matches, tried: list.length, failed };
}
