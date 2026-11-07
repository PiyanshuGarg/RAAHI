import { config } from "./config";
import type { Location } from "@/types";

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

export async function maptilerSearch(q: string, signal?: AbortSignal): Promise<Location[]> {
  if (!config.maptilerKey || q.trim().length < 2) return [];
  const url = `${BASE}/${encodeURIComponent(q.trim())}.json?key=${config.maptilerKey}&autocomplete=true&limit=6&country=in&language=en`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(res.status === 403 ? "MapTiler key rejected" : "Place search failed");
  const body = (await res.json()) as { features?: Feature[] };
  return (body.features ?? []).map(toLocation);
}

export async function maptilerReverse(lng: number, lat: number): Promise<Location | null> {
  if (!config.maptilerKey) return null;
  const res = await fetch(`${BASE}/${lng},${lat}.json?key=${config.maptilerKey}&limit=1&language=en`);
  if (!res.ok) throw new Error("Could not look up your location");
  const body = (await res.json()) as { features?: Feature[] };
  const f = body.features?.[0];
  return f ? { ...toLocation(f), coords: [lng, lat] } : null;
}
