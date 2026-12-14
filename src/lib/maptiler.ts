import { config } from "./config";
import type { Location } from "@/types";
import { validCoordinates } from "./coordinates";

/**
 * MapTiler Geocoding API (browser-safe: MapTiler keys are public, restrict them by domain
 * in your MapTiler dashboard). Returns REAL places with REAL coordinates — never fabricated.
 */
const BASE = "https://api.maptiler.com/geocoding";

interface Feature {
  id: string;
  place_name?: string;
  text?: string;
  center: [number, number];
  context?: { text?: string }[];
}

function toLocation(f: Feature): Location {
  const name = f.text ?? f.place_name ?? "Unknown place";
  const region = f.place_name && f.place_name !== name ? f.place_name.replace(`${name}, `, "") : (f.context?.map((c) => c.text).filter(Boolean).join(", ") ?? "");
  return { id: `mt-${f.id}`, name, region, coords: [f.center[0], f.center[1]] };
}

export const hasMapTiler = () => !!config.maptilerKey;

function parsePlaces(body: unknown): Location[] {
  if (!body || typeof body !== "object" || !("features" in body) || !Array.isArray(body.features)) throw new Error("Place search returned an invalid response");
  return body.features.map((f: Feature) => {
    if (!f || !f.id || !validCoordinates(f.center) || !(f.text || f.place_name)) throw new Error("Place search returned invalid location coordinates");
    return toLocation(f);
  });
}

async function fetchPlaces(url: string, signal?: AbortSignal): Promise<Location[]> {
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) ctrl.abort();
  const timer = setTimeout(abort, 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? "MapTiler key rejected or not allowed for this website" : res.status === 429 ? "Place search quota reached — try again later" : "Place search service unavailable");
    return parsePlaces(await res.json().catch(() => { throw new Error("Place search returned an invalid response"); }));
  } catch (e) {
    if (signal?.aborted) throw e;
    if ((e as Error).name === "AbortError") throw new Error("Place search timed out — try again");
    if (e instanceof TypeError) throw new Error("Unable to reach place search — check your connection");
    throw e;
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
}

export async function maptilerSearch(q: string, signal?: AbortSignal): Promise<Location[]> {
  if (q.trim().length < 2) return [];
  if (!config.maptilerKey) throw new Error("Location search is not configured: VITE_MAPTILER_API_KEY is missing");
  const url = `${BASE}/${encodeURIComponent(q.trim())}.json?key=${config.maptilerKey}&autocomplete=true&limit=6&country=in&language=en`;
  return fetchPlaces(url, signal);
}

export async function maptilerReverse(lng: number, lat: number): Promise<Location | null> {
  if (!config.maptilerKey) return null;
  if (!validCoordinates([lng, lat])) throw new Error("Invalid current location coordinates");
  const places = await fetchPlaces(`${BASE}/${lng},${lat}.json?key=${config.maptilerKey}&limit=1&language=en`);
  return places[0] ? { ...places[0], coords: [lng, lat] } : null;
}
