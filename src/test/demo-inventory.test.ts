import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDemo, hydrateDemo, ownsRide } from "@/store/demoStore";
import { matchRides } from "@/services/rideService";
import { DRIVERS } from "@/data/users";
import { todayPlus } from "@/lib/format";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-28T00:00:00"));
  localStorage.clear();
  useDemo.getState().reset();
});
afterEach(() => vi.useRealTimers());

describe("Expired demo inventory", () => {
  it("rehydrates expired untouched samples in place with upcoming dates, without duplicates", async () => {
    const ids = useDemo.getState().rides.map((r) => r.id);
    vi.setSystemTime(new Date("2026-11-07T00:00:00"));
    expect(matchRides(useDemo.getState().rides, {})).toHaveLength(0);
    await hydrateDemo();
    expect(useDemo.getState().rides.map((r) => r.id)).toEqual(ids);
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.date).toBe("2026-11-08");
    expect(matchRides(useDemo.getState().rides, {}).length).toBeGreaterThan(0);
    const refreshed = useDemo.getState().rides;
    await hydrateDemo();
    expect(useDemo.getState().rides).toEqual(refreshed);
  });

  it("does not change samples with edited seats, price, departure or cancelled status", async () => {
    useDemo.getState().updateRide("r001", { seatsAvailable: 2 });
    useDemo.getState().updateRide("r002", { pricePerSeat: 500 });
    useDemo.getState().updateRide("r003", { departure: "15:00" });
    useDemo.getState().cancelRide("r004");
    const protectedRides = useDemo.getState().rides.filter((r) => ["r001", "r002", "r003", "r004"].includes(r.id));
    vi.setSystemTime(new Date("2026-11-07T00:00:00"));
    await hydrateDemo();
    expect(useDemo.getState().rides.filter((r) => protectedRides.some((p) => p.id === r.id))).toEqual(protectedRides);
  });

  it("preserves cancelled booking history in another account even after seats were restored", async () => {
    useDemo.getState().signIn({ email: "piya@example.com", role: "passenger" });
    const b = useDemo.getState().book("r001", 1);
    useDemo.getState().cancelBooking(b.id);
    useDemo.getState().signOut();
    const accounts = useDemo.getState().accounts;
    vi.setSystemTime(new Date("2026-11-07T00:00:00"));
    await hydrateDemo();
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.date).toBe("2026-10-29");
    expect(useDemo.getState().rides.find((r) => r.id === "r009")?.date).toBe("2026-10-29");
    expect(useDemo.getState().accounts).toEqual(accounts);
    expect(useDemo.getState().bookings).toEqual([]);
  });

  it("leaves expired publications unchanged while restoring only eligible samples", async () => {
    useDemo.getState().signIn({ email: "driver@example.test", role: "driver" });
    const published = useDemo.getState().publish({ originId: "chandigarh", destinationId: "delhi", date: todayPlus(1), departure: "08:00", seats: 3, pricePerSeat: 500, pickupNote: "Main gate", dropoffNote: "Bus stand", vehicle: DRIVERS[0].vehicle, preferences: { pets: false, smoking: false, music: true, luggage: "medium", maxTwoInBack: true } });
    vi.setSystemTime(new Date("2026-11-07T00:00:00"));
    await hydrateDemo();
    expect(useDemo.getState().rides.find((r) => r.id === published.id)).toEqual(published);
    expect(useDemo.getState().rides.filter((r) => ownsRide(r, "driver@example.test"))).toEqual([published]);
    expect(matchRides(useDemo.getState().rides, {}).some((r) => r.id === published.id)).toBe(false);
    expect(matchRides(useDemo.getState().rides, { from: "Chandigarh", to: "New Delhi", date: "2026-11-08" }).length).toBeGreaterThan(0);
  });
});