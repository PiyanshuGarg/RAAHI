import { api } from "@/lib/api";
import { config } from "@/lib/config";
import { LOCATIONS } from "@/data/locations";
import { estimateRoute } from "@/lib/geo";
import type { Location, Route } from "@/types";

/**
 * Mapping abstraction. MapLibre only renders maps — geocoding, autocomplete
 * and routing must come from a provider proxied by your backend (keys stay server-side).
 * Without one, these return clearly-labelled SAMPLE results.
 */
export interface MapService {
  autocomplete(q: string): Promise<Location[]>;
  geocode(q: string): Promise<Location | null>;
  route(stops: Location[]): Promise<Route>;
}

const sample: MapService = {
  async autocomplete(q) {
    const s = q.trim().toLowerCase();
    return LOCATIONS.filter((l) => !s || l.name.toLowerCase().includes(s) || l.region.toLowerCase().includes(s)).slice(0, 6);
  },
  async geocode(q) {
    return (await this.autocomplete(q))[0] ?? null;
  },
  async route(stops) {
    return estimateRoute(stops);
  },
};

const http: MapService = {
  autocomplete: (q) => api<Location[]>(`/maps/autocomplete?q=${encodeURIComponent(q)}`),
  geocode: (q) => api<Location | null>(`/maps/geocode?q=${encodeURIComponent(q)}`),
  route: (stops) => api<Route>("/maps/route", { method: "POST", json: { stops: stops.map((s) => s.coords) } }),
};

export const mapService: MapService = config.useMock ? sample : http;
