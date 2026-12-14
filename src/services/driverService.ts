import { signalNotificationsChanged } from "@/services/notificationService";
import { api, delay } from "@/lib/api";
import { config } from "@/lib/config";
import { ownsRide, useDemo } from "@/store/demoStore";
import { mapBackendRide } from "@/services/rideService";
import type { Ride } from "@/types";

export interface DriverService {
  myRides(): Promise<Ride[]>;
  cancelRide(id: string): Promise<void>;
  updateRide(id: string, patch: { pricePerSeat?: number; seatsAvailable?: number; departure?: string }): Promise<void>;
  respond(bookingId: string, accept: boolean): Promise<void>;
}

const mock: DriverService = {
  async myRides() {
    await delay(300);
    const s = useDemo.getState();
    return s.user ? s.rides.filter((r) => ownsRide(r, s.user!.email)) : [];
  },
  async cancelRide(id) { await delay(400); useDemo.getState().cancelRide(id); },
  async updateRide(id, patch) { await delay(400); useDemo.getState().updateRide(id, patch); },
  async respond(id, accept) { await delay(300); useDemo.getState().respondRequest(id, accept); },
};

const http: DriverService = {
  myRides: async () => {
    const body = await api<{ rides: (Ride & { _id?: string })[] }>("/rides/my");
    return body.rides.map(mapBackendRide);
  },
  cancelRide: async (id) => { await api(`/rides/${id}/cancel`, { method: "POST" }); signalNotificationsChanged(); },
  updateRide: (id, patch) => api(`/rides/${id}`, { method: "PATCH", json: patch }),
  respond: async (id, accept) => { await api(`/bookings/${encodeURIComponent(id)}/${accept ? "accept" : "reject"}`, { method: "PATCH" }); signalNotificationsChanged(); },
};

export const driverService: DriverService = config.useMock ? mock : http;

/** Real mode only: the driver marks their departed ride as completed (never automatic). */
export async function completeRide(rideId: string): Promise<{ completedBookings: number }> {
  if (config.useMock) throw new Error("Completing rides needs the RAAHI server.");
  const body = await api<{ completedBookings: number }>(`/bookings/ride/${encodeURIComponent(rideId)}/complete`, { method: "POST" });
  signalNotificationsChanged();
  return body;
}

/** True once a ride's local departure time has passed (completion becomes possible, not automatic). */
export function hasDeparted(ride: Pick<Ride, "date" | "departure">, now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return ride.date < today || (ride.date === today && ride.departure <= time);
}
