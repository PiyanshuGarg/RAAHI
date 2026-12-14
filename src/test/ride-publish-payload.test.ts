import { describe, expect, it } from "vitest";
import { toBackendRidePayload } from "@/services/rideService";
import { LOCATIONS } from "@/data/locations";
import { ApiError } from "@/lib/api";
import type { PublishRideInput } from "@/types";

const [a, b] = LOCATIONS;

const input: PublishRideInput = {
  originId: a.id,
  destinationId: b.id,
  date: "2099-01-15",
  departure: "08:30",
  pickupNote: "Gate 2",
  dropoffNote: "Main terminal",
  vehicle: { make: "Maruti", model: "Swift", color: "White", year: 2023, plate: "CH 01 AB 1234", seats: 4 },
  seats: 3,
  pricePerSeat: 650,
  preferences: { pets: false, smoking: false, music: true, luggage: "medium", maxTwoInBack: true },
};

describe("toBackendRidePayload", () => {
  it("maps form input to the backend Ride schema", () => {
    const payload = toBackendRidePayload(input);
    expect(payload.origin).toEqual(a);
    expect(payload.destination).toEqual(b);
    expect(payload.date).toBe("2099-01-15");
    expect(payload.departure).toBe("08:30");
    expect(payload.pricePerSeat).toBe(650);
    expect(payload.seatsTotal).toBe(3);
    expect(payload.pickupNote).toBe("Gate 2");
    expect(payload.dropoffNote).toBe("Main terminal");
    expect(payload.preferences.music).toBe(true);
    // Never sends driver identity — the backend takes it from the session.
    expect("driver" in payload).toBe(false);
    expect("driverId" in payload).toBe(false);
  });

  it("rejects unknown city ids instead of posting a broken ride", () => {
    expect(() => toBackendRidePayload({ ...input, originId: "nowhere" })).toThrow(ApiError);
    expect(() => toBackendRidePayload({ ...input, destinationId: "nowhere" })).toThrow(ApiError);
  });

  it("preserves selected geocoded locations and actual route output", () => {
    const origin = { id: "mt-chd", name: "Chandigarh", region: "India", coords: [76.7794, 30.7333] as [number, number] };
    const destination = { id: "mt-ldh", name: "Ludhiana", region: "Punjab, India", coords: [75.8573, 30.901] as [number, number] };
    const route = { geometry: [origin.coords, [76.5, 30.8] as [number, number], destination.coords], distanceKm: 103.25, durationMin: 126, isSample: false };
    const payload = toBackendRidePayload({ ...input, originId: origin.id, destinationId: destination.id, origin, destination, route });
    expect(payload.origin).toEqual(origin);
    expect(payload.destination).toEqual(destination);
    expect(payload.route).toEqual(route);
    expect(payload.pickupNote).toBe("Gate 2");
    expect(payload.seatsTotal).toBe(3);
  });
});
