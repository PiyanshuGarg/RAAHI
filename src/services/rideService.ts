import { api, ApiError, delay } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import type { PublishRideInput, Ride, RideSearch } from "@/types";
import { findLocationByName, LOCATIONS } from "@/data/locations";
import { isoDate, todayPlus } from "@/lib/format";
import { validCoordinates } from "@/lib/coordinates";

export const normalizeCity = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export function searchErrors(q: RideSearch) {
  const errors: { from?: string; to?: string; date?: string; seats?: string } = {};
  if (q.from && q.to && normalizeCity(q.from) === normalizeCity(q.to)) errors.to = "Destination must differ from origin";
  if (q.date) {
    const parsed = new Date(`${q.date}T00:00:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q.date) || Number.isNaN(parsed.getTime()) || isoDate(parsed) !== q.date) errors.date = "Choose a valid travel date";
    else if (q.date < todayPlus(0)) errors.date = "Travel date cannot be in the past";
  }
  if (q.seats !== undefined && (!Number.isInteger(q.seats) || q.seats < 1 || q.seats > 6)) errors.seats = "Choose between 1 and 6 passengers";
  return errors;
}

export interface RideService {
  search(q: RideSearch): Promise<Ride[]>;
  get(id: string): Promise<Ride | null>;
  publish(input: PublishRideInput): Promise<Ride>;
}

export function matchRides(rides: Ride[], q: RideSearch) {
  const errors = searchErrors(q);
  const error = Object.values(errors)[0];
  if (error) throw new Error(error);
  const matchesCity = (location: Ride["origin"], query: string) => {
    const name = normalizeCity(query);
    // Exact names/IDs only: a typo must not silently match a prefix.
    return normalizeCity(location.name) === name || normalizeCity(location.id) === name;
  };
  const from = q.from?.trim();
  const to = q.to?.trim();
  const canonicalFrom = from ? findLocationByName(from) : undefined;
  const canonicalTo = to ? findLocationByName(to) : undefined;
  if (from && to && canonicalFrom?.id === canonicalTo?.id && canonicalFrom && canonicalTo && matchesCity(canonicalFrom, from) && matchesCity(canonicalTo, to)) throw new Error("Destination must differ from origin");
  const now = new Date();
  const today = isoDate(now);
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return rides.filter((r) => {
    if (r.status !== "scheduled") return false;
    if (r.date < today || (r.date === today && r.departure <= time)) return false;
    const stops = r.stops.length ? r.stops : [{ location: r.origin, kind: "pickup" }, { location: r.destination, kind: "dropoff" }];
    const fromIndex = from ? stops.findIndex((s) => matchesCity(s.location, from) && s.kind !== "dropoff") : 0;
    const toIndex = to ? stops.findIndex((s) => matchesCity(s.location, to) && s.kind !== "pickup") : stops.length - 1;
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= toIndex) return false;
    if (q.date && r.date !== q.date) return false;
    if (r.seatsAvailable < 1) return false;
    if (q.seats && r.seatsAvailable < q.seats) return false;
    if (q.type && r.type !== q.type) return false;
    return true;
  });
}

const mock: RideService = {
  async search(q) {
    await delay(500);
    return matchRides(useDemo.getState().rides, q);
  },
  async get(id) {
    await delay(250);
    return useDemo.getState().rides.find((r) => r.id === id) ?? null;
  },
  async publish(input) {
    await delay(600);
    return useDemo.getState().publish(input);
  },
};

/** Map the Offer-a-Ride form input to the backend Ride schema (POST /api/rides). */
export function toBackendRidePayload(input: PublishRideInput) {
  const origin = input.origin ?? LOCATIONS.find((l) => l.id === input.originId);
  const destination = input.destination ?? LOCATIONS.find((l) => l.id === input.destinationId);
  if (!origin || !destination || !validCoordinates(origin.coords) || !validCoordinates(destination.coords)) throw new ApiError(400, "Choose both cities from the list.");
  return {
    origin,
    destination,
    date: input.date,
    departure: input.departure,
    pricePerSeat: input.pricePerSeat,
    seatsTotal: input.seats,
    pickupNote: input.pickupNote,
    dropoffNote: input.dropoffNote,
    preferences: input.preferences,
    ...(input.route ? { route: input.route } : {}),
  };
}

/** MongoDB documents carry _id; the frontend Ride type uses id. */
type BackendRide = Ride & { _id?: string };
export const mapBackendRide = (r: BackendRide): Ride => ({ ...r, id: r.id ?? r._id ?? "" });

const http: RideService = {
  search: async (q) => {
    const params = new URLSearchParams(Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
    const body = await api<{ rides: BackendRide[]; total: number; page: number; pages: number }>(`/rides?${params}`);
    return body.rides.map(mapBackendRide);
  },
  get: async (id) => {
    const body = await api<{ ride: BackendRide }>(`/rides/${encodeURIComponent(id)}`);
    return mapBackendRide(body.ride);
  },
  publish: async (input) => {
    const body = await api<{ success: boolean; message: string; ride: BackendRide }>("/rides", {
      method: "POST",
      json: toBackendRidePayload(input),
    });
    return mapBackendRide(body.ride);
  },
};

export const rideService: RideService = config.useMock ? mock : http;
