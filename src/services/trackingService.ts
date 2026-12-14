import { api } from "@/lib/api";
import { config } from "@/lib/config";
import type { Location, Route } from "@/types";
import type { ListQuery, Paged } from "@/services/adminService";
export interface GPSLocation { latitude: number; longitude: number; accuracy: number; heading: number | null; timestamp: string }
export interface SOSIncident { id: string; bookingId: string; tripId: string; reporterId: string; reporterName?: string | null; reference?: string; status: "open" | "acknowledged" | "resolved" | "cancelled"; location: GPSLocation | null; reason: string | null; createdAt: string; handledAt: string | null }
export interface TripSnapshot { bookingId: string; reference: string; tripId: string | null; status: string; myRole: "driver" | "passenger"; rideId: string; route: Route; origin: Location; destination: Location; startedAt: string | null; location: GPSLocation | null; incidents: SOSIncident[] }
export const trackingAvailable = () => !config.useMock;
export const canTrack = (status: string) => status === "in_progress";
export const trackingEligible = (status: string) => status === "confirmed" || status === "completed";
export const locationFresh = (location: GPSLocation | null, now = Date.now()) => !!location && now - new Date(location.timestamp).getTime() < 120000;
const id = encodeURIComponent;
const unavailable = () => { if (config.useMock) throw new Error("Live tracking and SOS need the RAAHI server. Demo locations are never shared."); };
export const trackingService = {
  get: (bookingId: string) => { unavailable(); return api<TripSnapshot>(`/trips/${id(bookingId)}`); },
  start: (bookingId: string) => { unavailable(); return api<TripSnapshot>(`/trips/${id(bookingId)}/start`, { method: "POST" }); },
  end: (bookingId: string) => { unavailable(); return api<TripSnapshot>(`/trips/${id(bookingId)}/end`, { method: "POST" }); },
  sos: (bookingId: string, clientId: string) => { unavailable(); return api<{ incident: SOSIncident }>(`/trips/${id(bookingId)}/sos`, { method: "POST", json: { clientId } }); },
  cancelSOS: (incidentId: string, reason: string) => api(`/trips/incidents/${id(incidentId)}/cancel`, { method: "POST", json: { reason } }),
};
export interface ActiveTrip { id: string; reference: string; status: string; route: string; driver: string; passenger: string; startedAt: string }
const query = (q: ListQuery) => new URLSearchParams(Object.entries(q).filter(([,v]) => v !== undefined).map(([k,v]) => [k, String(v)])).toString();
export const adminTrackingService = {
  incidents: (q: ListQuery) => api<Paged<SOSIncident>>(`/admin/sos-incidents?${query(q)}`),
  activeTrips: (q: ListQuery) => api<Paged<ActiveTrip>>(`/admin/active-trips?${query(q)}`),
  action: (incidentId: string, action: "acknowledge" | "resolve", reason: string) => api(`/admin/sos-incidents/${id(incidentId)}/${action}`, { method: "PATCH", json: { reason } }),
};
