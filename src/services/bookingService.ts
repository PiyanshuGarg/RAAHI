import { api, delay } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import type { Booking } from "@/types";
import type { PaymentMethod } from "@/services/paymentService";
import { mapBackendRide } from "@/services/rideService";
import { signalNotificationsChanged } from "@/services/notificationService";

export interface BookingService {
  create(rideId: string, seats: number, paymentMethod?: PaymentMethod): Promise<Booking>;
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

// Server responses: rideSnapshot can be null if a ride document was removed.
type BackendBooking = Omit<Booking, "rideSnapshot"> & { rideSnapshot: Booking["rideSnapshot"] | null };
export const mapBackendBookings = (list: BackendBooking[]): Booking[] =>
  list.filter((b): b is Booking => !!b.rideSnapshot).map((b) => ({ ...b, rideSnapshot: mapBackendRide(b.rideSnapshot) }));

const http: BookingService = {
  // Only rideId + seats are sent; price, passenger and status are set by the server.
  create: async (rideId, seats, paymentMethod) => {
    const body = await api<{ booking: BackendBooking }>("/bookings", { method: "POST", json: { rideId, seats, paymentMethod } });
    signalNotificationsChanged();
    return mapBackendBookings([body.booking])[0];
  },
  cancel: async (id) => { await api(`/bookings/${encodeURIComponent(id)}/cancel`, { method: "POST" }); signalNotificationsChanged(); },
  mine: async () => mapBackendBookings((await api<{ bookings: BackendBooking[] }>("/bookings/my")).bookings),
};

/** Real mode: booking requests on rides owned by the signed-in driver. */
export const driverRequests = async (): Promise<Booking[]> =>
  mapBackendBookings((await api<{ bookings: BackendBooking[] }>("/bookings/driver/requests")).bookings);

export const bookingService: BookingService = config.useMock ? mock : http;
