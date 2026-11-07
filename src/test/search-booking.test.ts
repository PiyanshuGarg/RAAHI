import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { matchRides, searchErrors } from "@/services/rideService";
import { bookingService } from "@/services/bookingService";
import { useDemo } from "@/store/demoStore";
import { applyFilters, DEFAULT_FILTERS } from "@/components/rides/filters";
import { todayPlus } from "@/lib/format";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-28T00:00:00"));
  localStorage.clear();
  useDemo.getState().reset();
  useDemo.getState().signIn({ name: "Account A", email: "a@example.test", role: "passenger" });
});
afterEach(() => vi.useRealTimers());

describe("Search rules", () => {
  it("matches normalized city names, exact date and sufficient seats", () => {
    const result = matchRides(useDemo.getState().rides, { from: " CHANDIGARH ", to: " new   DELHI ", date: todayPlus(1), seats: 3 });
    expect(result.map((r) => r.id)).toEqual(["r001", "r003"]);
  });
  it("returns no rides for an unmatched route or unknown city, never a broad fallback", () => {
    expect(matchRides(useDemo.getState().rides, { from: "Shimla", to: "Amritsar" })).toEqual([]);
    expect(matchRides(useDemo.getState().rides, { from: "Chand", to: "Delhi" })).toEqual([]);
    expect(matchRides(useDemo.getState().rides, { from: "Mumbai", to: "Delhi" })).toEqual([]);
  });
  it("rejects identical cities including name/ID aliases", () => {
    expect(() => matchRides(useDemo.getState().rides, { from: "Delhi", to: "New Delhi" })).toThrow("Destination must differ");
  });
  it("rejects past and impossible dates", () => {
    expect(searchErrors({ date: "2026-10-27" }).date).toBe("Travel date cannot be in the past");
    expect(searchErrors({ date: "2026-02-30" }).date).toBe("Choose a valid travel date");
  });
  it("rejects fractional passenger counts", () => {
    expect(searchErrors({ seats: 1.5 }).seats).toBe("Choose between 1 and 6 passengers");
  });
  it("matches intermediate stops only in travel order", () => {
    expect(matchRides(useDemo.getState().rides, { from: "Ambala", to: "Panipat" }).map((r) => r.id)).toEqual(["r001", "r005"]);
    expect(matchRides(useDemo.getState().rides, { from: "Panipat", to: "Ambala" })).toEqual([]);
  });
  it("keeps price, time and seat filters and sorting working", () => {
    const rides = matchRides(useDemo.getState().rides, { from: "Chandigarh", to: "Delhi", date: todayPlus(1) });
    expect(applyFilters(rides, { ...DEFAULT_FILTERS, minSeats: 2, maxPrice: 450, times: ["morning"] }, "cheapest").map((r) => r.id)).toEqual(["r002", "r001"]);
  });
});

describe("Demo booking rules", () => {
  it("books one seat for exactly the advertised price and reduces shared seats", () => {
    const booking = useDemo.getState().book("r001", 1);
    expect(booking.total).toBe(450);
    expect(booking).toMatchObject({ seats: 1, passengerName: "Account A", status: "confirmed", mine: true });
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.seatsAvailable).toBe(2);
  });
  it("books multiple seats with multiplication only and updates search availability", () => {
    expect(useDemo.getState().book("r001", 2).total).toBe(900);
    expect(matchRides(useDemo.getState().rides, { from: "Chandigarh", to: "Delhi", seats: 2 }).some((r) => r.id === "r001")).toBe(false);
  });
  it("rejects overbooking and invalid counts without mutation", () => {
    for (const seats of [4, 0, -1, 1.5, NaN]) expect(() => useDemo.getState().book("r001", seats)).toThrow();
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.seatsAvailable).toBe(3);
    expect(useDemo.getState().bookings).toHaveLength(0);
  });
  it("restores seats once after eligible cancellation", () => {
    const b = useDemo.getState().book("r001", 2);
    useDemo.getState().cancelBooking(b.id);
    useDemo.getState().cancelBooking(b.id);
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.seatsAvailable).toBe(3);
    expect(useDemo.getState().bookings[0].status).toBe("cancelled");
  });
  it("does not restore seats for completed or departed bookings", () => {
    const b = useDemo.getState().book("r001", 1);
    useDemo.setState({ bookings: [{ ...b, status: "completed" }] });
    useDemo.getState().cancelBooking(b.id);
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.seatsAvailable).toBe(2);
    useDemo.setState({ bookings: [b] });
    vi.setSystemTime(new Date("2026-10-30T00:00:00"));
    useDemo.getState().cancelBooking(b.id);
    expect(useDemo.getState().bookings[0].status).toBe("confirmed");
  });
  it("isolates history across logout and restores the correct account", () => {
    const b = useDemo.getState().book("r001", 1);
    useDemo.getState().signOut();
    useDemo.getState().signIn({ email: "b@example.test", name: "Account B", role: "passenger" });
    expect(useDemo.getState().bookings).toEqual([]);
    useDemo.getState().cancelBooking(b.id);
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.seatsAvailable).toBe(2);
    useDemo.getState().signIn({ email: "a@example.test", role: "passenger" });
    expect(useDemo.getState().bookings[0].id).toBe(b.id);
  });
  it("collapses duplicate simultaneous submissions into one booking", async () => {
    const a = bookingService.create("r001", 1);
    const b = bookingService.create("r001", 1);
    await vi.advanceTimersByTimeAsync(700);
    expect((await a).id).toBe((await b).id);
    expect(useDemo.getState().bookings).toHaveLength(1);
    expect(useDemo.getState().rides.find((r) => r.id === "r001")?.seatsAvailable).toBe(2);
  });
  it("cannot finish a pending submission as a different account", async () => {
    const request = bookingService.create("r001", 1);
    const assertion = expect(request).rejects.toThrow("Your account changed");
    useDemo.getState().signOut();
    useDemo.getState().signIn({ email: "b@example.test", role: "passenger" });
    await vi.advanceTimersByTimeAsync(700);
    await assertion;
    expect(useDemo.getState().bookings).toHaveLength(0);
  });
  it("holds pending booking seats once and releases once on rejection", () => {
    const b = useDemo.getState().book("r002", 1);
    expect(b.status).toBe("pending");
    useDemo.getState().respondRequest(b.id, false);
    useDemo.getState().respondRequest(b.id, false);
    expect(useDemo.getState().rides.find((r) => r.id === "r002")?.seatsAvailable).toBe(2);
  });
  it("rejects guest and unknown-ride bookings", () => {
    expect(() => useDemo.getState().book("unknown", 1)).toThrow("no longer exists");
    useDemo.getState().signOut();
    expect(() => useDemo.getState().book("r001", 1)).toThrow("log in");
  });
});