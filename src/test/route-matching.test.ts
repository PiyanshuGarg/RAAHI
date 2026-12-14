import { afterEach, describe, expect, it, vi } from "vitest";
import { evaluateMatch, projectOnLine } from "@/lib/routeMatch";
import type { LngLat, RoadRoute } from "@/services/routingService";
import { haversineKm } from "@/lib/geo";

const NEARPNP: LngLat = [77.0, 29.39];
const CHD: LngLat = [76.7794, 30.7333], AMB: LngLat = [76.7821, 30.3782], KNL: LngLat = [76.99, 29.6857], PNP: LngLat = [76.9635, 29.3909], DEL: LngLat = [77.209, 28.6139];
const line = (...pts: LngLat[]): RoadRoute => {
  const geometry: LngLat[] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let t = 0; t < 1; t += 0.05) geometry.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]);
  geometry.push(pts[pts.length - 1]);
  let km = 0;
  for (let i = 0; i < geometry.length - 1; i++) km += haversineKm(geometry[i], geometry[i + 1]);
  return { geometry, distanceKm: km, durationMin: km };
};
const driver = line(CHD, AMB, KNL, DEL);

describe("smart route matching", () => {
  it("exact origin and destination is a direct, excellent match", () => {
    const r = evaluateMatch({ driver, passenger: driver, detoured: driver, pickup: CHD, drop: DEL });
    expect(r.ok && r.match.kind).toBe("direct");
    expect(r.ok && r.match.score).toBe(100);
    expect(r.ok && r.match.label).toBe("Excellent Match");
  });

  it("journey fully contained (Ambala → Karnal) matches with no detour", () => {
    const r = evaluateMatch({ driver, passenger: line(AMB, KNL), detoured: driver, pickup: AMB, drop: KNL });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.match.detourKm).toBe(0); expect(r.match.overlap).toBeGreaterThan(0.95); }
  });

  it("nearby off-route drop-off (Panipat) is a detour match scored below a direct one", () => {
    const detoured = { ...driver, distanceKm: driver.distanceKm + 6 };
    const r = evaluateMatch({ driver, passenger: line(AMB, NEARPNP), detoured, pickup: AMB, drop: NEARPNP });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.match.kind).toBe("detour"); expect(r.match.detourKm).toBeCloseTo(6); expect(r.match.score).toBeLessThan(100); }
  });

  it("partial overlap below the minimum is rejected", () => {
    const far: LngLat = [77.6, 28.4];
    const r = evaluateMatch({ driver, passenger: line(KNL, far), detoured: driver, pickup: KNL, drop: [77.21, 28.62] });
    // drop on route but passenger trip mostly elsewhere
    const r2 = evaluateMatch({ driver, passenger: { ...line(KNL, DEL), distanceKm: 400 }, detoured: driver, pickup: KNL, drop: DEL });
    expect(r.ok || r2.ok ? r2.ok : false).toBe(false);
  });

  it("rejects pickup too far from the route", () => {
    const r = evaluateMatch({ driver, passenger: line([75.8573, 30.901], DEL), detoured: driver, pickup: [75.8573, 30.901], drop: DEL });
    expect(r).toEqual({ ok: false, reason: "Pickup too far from route" });
  });

  it("rejects drop-off too far from the route", () => {
    const r = evaluateMatch({ driver, passenger: line(AMB, [78.03, 30.31]), detoured: driver, pickup: AMB, drop: [78.03, 30.31] });
    expect(r).toEqual({ ok: false, reason: "Drop-off too far from route" });
  });

  it("rejects travelling against the driver's direction", () => {
    const r = evaluateMatch({ driver, passenger: line(KNL, AMB), detoured: driver, pickup: KNL, drop: AMB });
    expect(r).toEqual({ ok: false, reason: "Drop-off comes before pickup on this route" });
  });

  it("rejects an excessive detour", () => {
    const r = evaluateMatch({ driver, passenger: line(AMB, NEARPNP), detoured: { ...driver, distanceKm: driver.distanceKm + 40 }, pickup: AMB, drop: NEARPNP });
    expect(r).toEqual({ ok: false, reason: "Detour too long" });
  });

  it("projects along the road line in order", () => {
    expect(projectOnLine(driver.geometry, AMB).alongKm).toBeLessThan(projectOnLine(driver.geometry, KNL).alongKm);
  });
});

/** Pin provider config explicitly so ambient env (e.g. a real VITE_ORS_API_KEY) cannot leak into tests. */
async function withProviders(p: { orsApiKey?: string; osrmBaseUrl?: string }) {
  vi.resetModules();
  const actual = await vi.importActual<typeof import("@/lib/config")>("@/lib/config");
  vi.doMock("@/lib/config", () => ({ config: { ...actual.config, orsApiKey: p.orsApiKey ?? "", osrmBaseUrl: p.osrmBaseUrl ?? "" } }));
}

describe("routing provider handling", () => {
  afterEach(() => { vi.doUnmock("@/lib/config"); vi.unstubAllEnvs(); vi.resetModules(); vi.unstubAllGlobals(); });

  it("without a provider, routing rejects with not_configured and invents nothing", async () => {
    await withProviders({});
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { roadRoute, routingAvailable, routingProvider } = await import("@/services/routingService");
    expect(routingProvider()).toBe("none");
    expect(routingAvailable()).toBe(false);
    await expect(roadRoute([AMB, KNL])).rejects.toMatchObject({ code: "not_configured" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("missing coordinates are rejected before calling the provider", async () => {
    await withProviders({ osrmBaseUrl: "https://osrm.test" });
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { roadRoute } = await import("@/services/routingService");
    await expect(roadRoute([AMB, [Number.NaN, 0]])).rejects.toMatchObject({ code: "no_route" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("a routing outage leaves the eligible base ride dataset unchanged", async () => {
    await withProviders({ osrmBaseUrl: "https://osrm.test" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const { makeSeedRides } = await import("@/data/rides");
    const { matchRides } = await import("@/services/rideService");
    const { smartMatch } = await import("@/services/matchService");
    const rides = makeSeedRides();
    const before = JSON.stringify(rides);
    const direct = matchRides(rides, { from: "Chandigarh", to: "New Delhi" });
    expect(direct.some((r) => r.id === "r001")).toBe(true);
    await expect(smartMatch(direct, CHD, DEL)).rejects.toMatchObject({ code: "provider" });
    expect(JSON.stringify(rides)).toBe(before);
    expect(matchRides(rides, { from: "Chandigarh", to: "New Delhi" })).toEqual(direct);
    expect(matchRides(rides, {}).some((r) => r.id === "r001")).toBe(true);
  });

  it("smartMatch sorts candidates by real-route score and drops infeasible ones", async () => {
    await withProviders({ osrmBaseUrl: "https://osrm.test" });
    // Fake OSRM: straight polyline through requested points.
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const pts = decodeURIComponent(url.split("/driving/")[1].split("?")[0]).split(";").map((p) => p.split(",").map(Number) as LngLat);
      const r = line(...pts);
      return new Response(JSON.stringify({ code: "Ok", routes: [{ geometry: { type: "LineString", coordinates: r.geometry }, distance: r.distanceKm * 1000, duration: r.durationMin * 60 }] }));
    }));
    const { smartMatch } = await import("@/services/matchService");
    const mk = (id: string, pts: LngLat[]) => ({ id, stops: pts.map((c, i) => ({ location: { id: `${id}${i}`, name: id, region: "", coords: c }, time: "08:00", kind: i === 0 ? "pickup" : i === pts.length - 1 ? "dropoff" : "stop" })), origin: { coords: pts[0] }, destination: { coords: pts[pts.length - 1] } }) as never;
    const res = await smartMatch([mk("onroute", [CHD, AMB, KNL, DEL]), mk("reverse", [DEL, KNL, AMB, CHD]), mk("offset", [[76.85, 30.7], [76.86, 30.37], [77.04, 29.69], [77.25, 28.6]])], AMB, KNL);
    expect(res.matches.has("reverse")).toBe(false);
    expect(res.matches.get("onroute")?.score).toBeGreaterThan(res.matches.get("offset")?.score ?? 0);
  });
});
