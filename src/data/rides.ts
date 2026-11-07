import type { Ride, RideType } from "@/types";
import { DRIVERS } from "./users";
import { getLocation } from "./locations";
import { estimateRoute } from "@/lib/geo";
import { addMinutes, todayPlus } from "@/lib/format";

type Seed = [from: string, to: string, via: string[], day: number, time: string, price: number, seats: number, drv: number, type?: RideType];

const SEEDS: Seed[] = [
  ["chandigarh", "delhi", ["ambala", "panipat"], 1, "06:30", 450, 3, 0],
  ["chandigarh", "delhi", ["ambala"], 1, "09:15", 420, 2, 1],
  ["chandigarh", "delhi", ["panipat"], 1, "14:00", 390, 4, 2],
  ["chandigarh", "delhi", [], 1, "18:45", 480, 1, 3],
  ["chandigarh", "delhi", ["ambala", "panipat"], 2, "07:00", 430, 3, 4],
  ["delhi", "jaipur", ["gurugram"], 1, "05:45", 520, 3, 5],
  ["delhi", "jaipur", ["gurugram"], 1, "11:30", 560, 2, 3],
  ["delhi", "jaipur", [], 2, "16:00", 499, 4, 2],
  ["chandigarh", "manali", ["kullu"], 1, "05:00", 790, 2, 0],
  ["chandigarh", "manali", ["kullu"], 2, "06:15", 820, 5, 4],
  ["chandigarh", "manali", [], 3, "21:30", 750, 3, 2],
  ["amritsar", "chandigarh", ["ludhiana"], 1, "08:00", 380, 3, 1],
  ["amritsar", "chandigarh", ["ludhiana"], 1, "15:30", 350, 2, 5],
  ["delhi", "dehradun", ["panipat"], 1, "06:00", 540, 3, 4],
  ["delhi", "dehradun", [], 1, "13:45", 590, 1, 0],
  ["delhi", "dehradun", ["rishikesh"], 2, "07:30", 610, 4, 2],
  ["chandigarh", "shimla", [], 1, "10:00", 320, 3, 3],
  ["chandigarh", "mohali", [], 0, "09:20", 90, 3, 1, "local"],
  ["delhi", "gurugram", [], 0, "08:40", 140, 2, 5, "local"],
  ["delhi", "noida", [], 0, "18:10", 120, 3, 2, "local"],
];

/** Called lazily (never at module scope) so dates are relative to the visitor's today. */
export function makeSeedRides(): Ride[] {
  return SEEDS.map(([from, to, via, day, time, price, seats, drv, type], i) => {
    const o = getLocation(from)!;
    const d = getLocation(to)!;
    const viaLocs = via.map((v) => getLocation(v)!);
    const all = [o, ...viaLocs, d];
    const route = estimateRoute(all);
    const driver = DRIVERS[drv];
    const seg = route.durationMin / (all.length - 1);
    return {
      id: `r${String(i + 1).padStart(3, "0")}`,
      type: type ?? "intercity",
      driver,
      origin: o,
      destination: d,
      stops: all.map((loc, k) => ({
        location: loc,
        time: addMinutes(time, Math.round(seg * k)).time,
        kind: k === 0 ? "pickup" : k === all.length - 1 ? "dropoff" : "stop",
        note: k === 0 ? `${loc.name} main bus stand, gate 2` : k === all.length - 1 ? `${loc.name} city centre` : "Short stop",
      })),
      date: todayPlus(day),
      departure: time,
      route,
      pricePerSeat: price,
      seatsTotal: driver.vehicle.seats,
      seatsAvailable: Math.min(seats, driver.vehicle.seats),
      preferences: {
        pets: i % 3 === 0,
        smoking: i % 7 === 0,
        music: i % 2 === 0,
        luggage: (["medium", "small", "large", "none"] as const)[i % 4],
        maxTwoInBack: i % 2 === 1,
      },
      status: "scheduled",
      instantBooking: i % 3 !== 1,
    };
  });
}
