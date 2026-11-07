import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { matchRides } from "@/services/rideService";
import { ownsRide, useDemo } from "@/store/demoStore";
import { todayPlus } from "@/lib/format";
import { LOCATIONS } from "@/data/locations";
import { DRIVERS } from "@/data/users";
import type { PublishRideInput } from "@/types";

const input = (): PublishRideInput => ({
  originId: LOCATIONS[0].id,
  destinationId: LOCATIONS[1].id,
  date: todayPlus(2),
  departure: "09:00",
  pickupNote: "Main gate",
  dropoffNote: "Bus stand",
  vehicle: DRIVERS[0].vehicle,
  seats: 3,
  pricePerSeat: 300,
  preferences: { pets: false, smoking: false, music: true, luggage: "medium", maxTwoInBack: true },
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-28T00:00:00"));
  localStorage.clear();
  useDemo.getState().reset();
  useDemo.getState().signIn({ name: "Driver A", email: "driver@example.test", role: "driver" });
});
afterEach(() => vi.useRealTimers());

describe("Driver ride CRUD", () => {
  it("publishes a ride owned by the signed-in driver and visible in search", () => {
    const ride = useDemo.getState().publish(input());
    expect(ride.publishedByMe).toBe(true);
    expect(ride.driver.name).toBe("Driver A");
    expect(ride.status).toBe("scheduled");
    expect(matchRides(useDemo.getState().rides, { date: todayPlus(2) }).some((r) => r.id === ride.id)).toBe(true);
  });

  it("edits the same ride record without creating a duplicate", () => {
    const ride = useDemo.getState().publish(input());
    const count = useDemo.getState().rides.length;
    useDemo.getState().updateRide(ride.id, { pricePerSeat: 350, seatsAvailable: 2, departure: "10:30" });
    const updated = useDemo.getState().rides.find((r) => r.id === ride.id)!;
    expect(useDemo.getState().rides).toHaveLength(count);
    expect(updated).toMatchObject({ pricePerSeat: 350, seatsAvailable: 2, departure: "10:30" });
  });

  it("cancelled rides leave search results and reject new bookings", () => {
    const ride = useDemo.getState().publish(input());
    useDemo.getState().cancelRide(ride.id);
    expect(useDemo.getState().rides.find((r) => r.id === ride.id)?.status).toBe("cancelled");
    expect(matchRides(useDemo.getState().rides, { date: todayPlus(2) }).some((r) => r.id === ride.id)).toBe(false);
    useDemo.getState().signIn({ name: "Passenger B", email: "pax@example.test", role: "passenger" });
    expect(() => useDemo.getState().book(ride.id, 1)).toThrow("not accepting bookings");
  });

  it("cancelling a ride preserves existing booking records", () => {
    const ride = useDemo.getState().publish(input());
    useDemo.getState().signIn({ name: "Passenger B", email: "pax@example.test", role: "passenger" });
    const booking = useDemo.getState().book(ride.id, 1);
    useDemo.getState().signIn({ name: "Driver A", email: "driver@example.test", role: "driver" });
    useDemo.getState().cancelRide(ride.id);
    const kept = useDemo.getState().bookings.find((b) => b.id === booking.id);
    expect(kept).toBeDefined();
    expect(kept?.status).toBe("confirmed");
  });

  it("driver only sees their own published rides in My Rides", () => {
    const mine = useDemo.getState().publish(input());
    const visible = useDemo.getState().rides.filter((r) => ownsRide(r, "driver@example.test"));
    expect(visible.map((r) => r.id)).toEqual([mine.id]);
  });
});
