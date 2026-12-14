import type { PaymentMethod, PaymentStatus } from "@/services/paymentService";
export type RideType = "local" | "intercity";
export type AccountRole = "passenger" | "driver" | "admin";

export interface Location {
  id: string;
  name: string;
  region: string;
  /** [longitude, latitude] */
  coords: [number, number];
}

export interface RouteStop {
  location: Location;
  time: string; // HH:MM
  kind: "pickup" | "stop" | "dropoff";
  note?: string;
}

export interface Route {
  /** [lng, lat][] — sample geometry unless a routing provider is configured */
  geometry: [number, number][];
  distanceKm: number;
  durationMin: number;
  isSample: boolean;
}

export interface RidePreferences {
  pets: boolean;
  smoking: boolean;
  music: boolean;
  luggage: "none" | "small" | "medium" | "large";
  maxTwoInBack: boolean;
}

export interface Vehicle {
  make: string;
  model: string;
  color: string;
  year: number;
  plate: string;
  seats: number;
}

export interface Review {
  id: string;
  author: string;
  avatar: string;
  rating: number;
  text: string;
  date: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatar: string;
  role: AccountRole;
  bio?: string;
  memberSince: string;
  verified: { email: boolean; phone: boolean; id: boolean };
  rating: number;
  /** Number of real, visible reviews (backend). Absent for demo identities. */
  ratingCount?: number;
  reviews: Review[];
  tripsCompleted?: number;
  /** True for local demo identities — never real backend accounts. */
  demo?: boolean;
}

export interface Driver extends User {
  role: "driver";
  vehicle: Vehicle;
  tripsCompleted: number;
}

export type RideStatus = "scheduled" | "cancelled" | "completed";

export interface Ride {
  id: string;
  type: RideType;
  driver: Driver;
  origin: Location;
  destination: Location;
  stops: RouteStop[];
  date: string; // YYYY-MM-DD
  departure: string; // HH:MM
  route: Route;
  pricePerSeat: number;
  seatsTotal: number;
  seatsAvailable: number;
  preferences: RidePreferences;
  status: RideStatus;
  instantBooking: boolean;
  publishedByMe?: boolean;
  /** Normalized email of the demo account that published this ride. */
  ownerEmail?: string;
}

export type BookingStatus = "confirmed" | "pending" | "rejected" | "cancelled" | "completed";

export interface Booking {
  id: string;
  reference: string;
  rideId: string;
  rideSnapshot: Ride;
  passengerName: string;
  seats: number;
  total: number;
  status: BookingStatus;
  paymentMethod?: PaymentMethod;
  paymentStatus?: PaymentStatus;
  createdAt: string;
  mine: boolean;
  /** Real mode only: safe passenger profile shown to the ride's driver. */
  passenger?: { id: string; name: string; avatar: string; rating: number; tripsCompleted: number } | null;
}

export interface SavedPlace {
  id: string;
  label: string;
  location: Location;
}

export interface RideSearch {
  from?: string;
  to?: string;
  date?: string;
  seats?: number;
  type?: RideType;
  /** Optional exact coordinates of the chosen pickup / drop-off places. */
  fromLng?: number;
  fromLat?: number;
  toLng?: number;
  toLat?: number;
}

export interface PublishRideInput {
  originId: string;
  destinationId: string;
  /** Selected geocoded places override legacy demo identifiers. */
  origin?: Location;
  destination?: Location;
  route?: Route;
  date: string;
  departure: string;
  pickupNote: string;
  dropoffNote: string;
  vehicle: Vehicle;
  seats: number;
  pricePerSeat: number;
  preferences: RidePreferences;
}
