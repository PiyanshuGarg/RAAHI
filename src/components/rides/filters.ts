import type { Ride, RideType } from "@/types";
import { hourOf } from "@/lib/format";

export type TimeSlot = "early" | "morning" | "afternoon" | "evening";
export const TIME_SLOTS: { id: TimeSlot; label: string; range: [number, number] }[] = [
  { id: "early", label: "Before 06:00", range: [0, 6] },
  { id: "morning", label: "06:00 – 12:00", range: [6, 12] },
  { id: "afternoon", label: "12:00 – 18:00", range: [12, 18] },
  { id: "evening", label: "After 18:00", range: [18, 24] },
];

export interface Filters {
  times: TimeSlot[];
  maxPrice: number;
  minSeats: number;
  minRating: number;
  luggage: boolean;
  pets: boolean;
  smokeFree: boolean;
  type: RideType | "any";
}
export type SortKey = "earliest" | "cheapest" | "fastest" | "rating" | "match";

export const DEFAULT_FILTERS: Filters = { times: [], maxPrice: 2000, minSeats: 1, minRating: 0, luggage: false, pets: false, smokeFree: false, type: "any" };

export function applyFilters(rides: Ride[], f: Filters, sort: SortKey) {
  const out = rides.filter((r) => {
    if (f.times.length && !f.times.some((t) => { const slot = TIME_SLOTS.find((s) => s.id === t); if (!slot) return false; const [a, b] = slot.range; const h = hourOf(r.departure); return h >= a && h < b; })) return false;
    if (r.pricePerSeat > f.maxPrice) return false;
    if (r.seatsAvailable < f.minSeats) return false;
    if (r.driver.rating < f.minRating) return false;
    if (f.luggage && r.preferences.luggage === "none") return false;
    if (f.pets && !r.preferences.pets) return false;
    if (f.smokeFree && r.preferences.smoking) return false;
    if (f.type !== "any" && r.type !== f.type) return false;
    return true;
  });
  const by: Record<SortKey, (a: Ride, b: Ride) => number> = {
    earliest: (a, b) => (a.date + a.departure).localeCompare(b.date + b.departure),
    cheapest: (a, b) => a.pricePerSeat - b.pricePerSeat,
    fastest: (a, b) => a.route.durationMin - b.route.durationMin,
    rating: (a, b) => b.driver.rating - a.driver.rating,
    match: () => 0, // ordered by match score in Explore
  };
  return out.sort(by[sort]);
}
