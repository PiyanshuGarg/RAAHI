import type { Location, Route } from "@/types";

const R = 6371;
export function haversineKm(a: [number, number], b: [number, number]) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Builds a gently curved SAMPLE line between points. Not real road geometry. */
export function sampleGeometry(points: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.12;
    const my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.12;
    for (let t = 0; t <= 1; t += 0.05) {
      const x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * mx + t * t * b[0];
      const y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * my + t * t * b[1];
      out.push([x, y]);
    }
  }
  return out;
}

/** Sample estimate: road distance ≈ 1.25 × straight-line, ~55 km/h average. */
export function estimateRoute(stops: Location[]): Route {
  let km = 0;
  for (let i = 0; i < stops.length - 1; i++) km += haversineKm(stops[i].coords, stops[i + 1].coords);
  const distanceKm = Math.round(km * 1.25);
  return {
    geometry: sampleGeometry(stops.map((s) => s.coords)),
    distanceKm,
    durationMin: Math.max(20, Math.round((distanceKm / 55) * 60)),
    isSample: true,
  };
}

/** Fare guidance in INR: ~₹2.4 per km per seat, rounded to ₹10. */
export function suggestedFare(distanceKm: number) {
  const base = Math.round((distanceKm * 2.4) / 10) * 10;
  return { low: Math.max(50, base - 60), suggested: Math.max(60, base), high: base + 80 };
}
