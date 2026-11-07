import { haversineKm } from "./geo";
import { MATCHING, type MatchingConfig } from "./matchingConfig";
import type { LngLat, RoadRoute } from "@/services/routingService";

export interface Projection { distanceKm: number; alongKm: number; index: number }

/** Nearest point on a road polyline: distance to the line and distance travelled along it. */
export function projectOnLine(line: LngLat[], p: LngLat): Projection {
  let best: Projection = { distanceKm: Infinity, alongKm: 0, index: 0 };
  let along = 0;
  // Local equirectangular projection per segment is accurate at these scales.
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    const kx = 111.32 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180), ky = 110.57;
    const bx = (b[0] - a[0]) * kx, by = (b[1] - a[1]) * ky;
    const px = (p[0] - a[0]) * kx, py = (p[1] - a[1]) * ky;
    const len2 = bx * bx + by * by;
    const t = len2 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
    const d = Math.hypot(px - t * bx, py - t * by);
    const seg = Math.sqrt(len2);
    if (d < best.distanceKm) best = { distanceKm: d, alongKm: along + t * seg, index: i };
    along += seg;
  }
  if (line.length === 1) best = { distanceKm: haversineKm(line[0], p), alongKm: 0, index: 0 };
  return best;
}

export type MatchLabel = "Excellent Match" | "Good Match" | "Partial Match";
export interface RouteMatch {
  kind: "direct" | "detour";
  score: number;
  label: MatchLabel;
  overlap: number;
  pickupKm: number;
  dropKm: number;
  detourKm: number;
  /** Passenger's own road trip. */
  tripKm: number;
  tripMin: number;
  /** Driver's road route (for map display). */
  driverGeometry: LngLat[];
  /** Part of the driver's route the passenger shares. */
  segment: LngLat[];
  pickupAlongKm: number;
  dropAlongKm: number;
}
export type MatchResult = { ok: true; match: RouteMatch } | { ok: false; reason: string };

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Feasibility + score from REAL road routes. Infeasible rides are rejected, never scored low. */
export function evaluateMatch(input: { driver: RoadRoute; passenger: RoadRoute; detoured?: RoadRoute; pickup: LngLat; drop: LngLat; cfg?: MatchingConfig }): MatchResult {
  const cfg = input.cfg ?? MATCHING;
  const { driver, passenger, pickup, drop } = input;
  const p = projectOnLine(driver.geometry, pickup);
  const d = projectOnLine(driver.geometry, drop);
  if (p.distanceKm > cfg.maxPickupKm) return { ok: false, reason: "Pickup too far from route" };
  if (d.distanceKm > cfg.maxDropKm) return { ok: false, reason: "Drop-off too far from route" };
  if (p.alongKm >= d.alongKm) return { ok: false, reason: "Drop-off comes before pickup on this route" };
  const overlap = clamp01((d.alongKm - p.alongKm) / Math.max(0.1, passenger.distanceKm));
  if (overlap < cfg.minOverlap) return { ok: false, reason: "Too little of your trip follows this route" };
  const near = p.distanceKm <= cfg.directKm && d.distanceKm <= cfg.directKm;
  let detourKm = 0;
  if (!near) {
    if (!input.detoured) return { ok: false, reason: "Detour could not be calculated" };
    detourKm = Math.max(0, input.detoured.distanceKm - driver.distanceKm);
  } else if (input.detoured) detourKm = Math.max(0, input.detoured.distanceKm - driver.distanceKm);
  const maxDetour = Math.min(cfg.maxDetourKm, driver.distanceKm * cfg.maxDetourRatio);
  if (detourKm > maxDetour) return { ok: false, reason: "Detour too long" };
  const w = cfg.weights;
  const score = Math.round(
    w.overlap * overlap +
    w.pickup * clamp01(1 - p.distanceKm / cfg.maxPickupKm) +
    w.drop * clamp01(1 - d.distanceKm / cfg.maxDropKm) +
    w.detour * clamp01(1 - detourKm / Math.max(0.1, maxDetour)),
  );
  const final = Math.max(0, Math.min(100, score));
  return {
    ok: true,
    match: {
      kind: near && detourKm <= cfg.directDetourKm ? "direct" : "detour",
      score: final,
      label: final >= cfg.labels.excellent ? "Excellent Match" : final >= cfg.labels.good ? "Good Match" : "Partial Match",
      overlap, pickupKm: p.distanceKm, dropKm: d.distanceKm, detourKm,
      tripKm: passenger.distanceKm, tripMin: passenger.durationMin,
      driverGeometry: driver.geometry,
      segment: driver.geometry.slice(p.index, d.index + 2),
      pickupAlongKm: p.alongKm, dropAlongKm: d.alongKm,
    },
  };
}
