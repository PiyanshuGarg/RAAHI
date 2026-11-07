import { api, delay } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import type { Booking } from "@/types";

export interface BookingService {
  create(rideId: string, seats: number): Promise<Booking>;
  cancel(bookingId: string): Promise<void>;
  mine(): Promise<Booking[]>;
}

// Collapse accidental simultaneous submits, not intentional later bookings.
const inFlight = new Map<string, Promise<Booking>>();
const mock: BookingService = {
  async create(rideId, seats) {
    const email = useDemo.getState().user?.email;
    if (!email) throw new Error("Please log in to book your ride.");
    const key = `${email}:${rideId}`;
    const existing = inFlight.get(key);
    if (existing) return existing;
    const request = (async () => {
      await delay(700);
      if (useDemo.getState().user?.email !== email) throw new Error("Your account changed. Please try again.");
      return useDemo.getState().book(rideId, seats);
    })();
    inFlight.set(key, request);
    try { return await request; } finally { inFlight.delete(key); }
  },
  async cancel(id) {
    const email = useDemo.getState().user?.email;
    if (!email) throw new Error("Please log in to manage bookings.");
    await delay(400);
    if (useDemo.getState().user?.email !== email) throw new Error("Your account changed. Please try again.");
    useDemo.getState().cancelBooking(id);
  },
  async mine() {
    return useDemo.getState().bookings.filter((b) => b.mine);
  },
};

const http: BookingService = {
  create: (rideId, seats) => api<Booking>("/bookings", { method: "POST", json: { rideId, seats } }),
  cancel: (id) => api<void>(`/bookings/${id}/cancel`, { method: "POST" }),
  mine: () => api<Booking[]>("/bookings/me"),
};

export const bookingService: BookingService = config.useMock ? mock : http;
