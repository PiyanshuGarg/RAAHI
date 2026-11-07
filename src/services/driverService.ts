import { api, delay } from "@/lib/api";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";

export interface DriverService {
  cancelRide(id: string): Promise<void>;
  updateRide(id: string, patch: { pricePerSeat?: number; seatsAvailable?: number; departure?: string }): Promise<void>;
  respond(bookingId: string, accept: boolean): Promise<void>;
}

const mock: DriverService = {
  async cancelRide(id) { await delay(400); useDemo.getState().cancelRide(id); },
  async updateRide(id, patch) { await delay(400); useDemo.getState().updateRide(id, patch); },
  async respond(id, accept) { await delay(300); useDemo.getState().respondRequest(id, accept); },
};

const http: DriverService = {
  cancelRide: (id) => api(`/driver/rides/${id}/cancel`, { method: "POST" }),
  updateRide: (id, patch) => api(`/driver/rides/${id}`, { method: "PATCH", json: patch }),
  respond: (id, accept) => api(`/driver/requests/${id}`, { method: "POST", json: { accept } }),
};

export const driverService: DriverService = config.useMock ? mock : http;
