/** Tunable smart-matching thresholds and weights. Change values here only. */
export const MATCHING = {
  /** Max distance (km) from the pickup point to the driver's road route. */
  maxPickupKm: 8,
  /** Max distance (km) from the drop-off point to the driver's road route. */
  maxDropKm: 8,
  /** Points this close (km) to the route, with tiny detour, count as a direct match. */
  directKm: 2,
  /** Detours at or below this many km are treated as "no detour". */
  directDetourKm: 1.5,
  /** Hard detour limits: absolute km and fraction of the original route. */
  maxDetourKm: 25,
  maxDetourRatio: 0.2,
  /** Minimum share of the passenger's own road trip that must run along the driver's route. */
  minOverlap: 0.5,
  /** Score weights (sum = 100). */
  weights: { overlap: 40, pickup: 25, drop: 20, detour: 15 },
  labels: { excellent: 80, good: 60 },
  /** At most this many candidate rides are routed per search (each costs routing calls). */
  maxCandidates: 12,
  /** Generous straight-line pre-filter (km) used only to skip obviously distant rides before routing. */
  prefilterKm: 60,
  timeoutMs: 9000,
};
export type MatchingConfig = typeof MATCHING;
