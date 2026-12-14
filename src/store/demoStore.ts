import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { Booking, PublishRideInput, Ride, SavedPlace, User, AccountRole } from "@/types";
import { makeSeedRides } from "@/data/rides";
import { DEMO_USER, DRIVERS } from "@/data/users";
import { getLocation, LOCATIONS } from "@/data/locations";
import { estimateRoute } from "@/lib/geo";
import { addMinutes, todayPlus } from "@/lib/format";

/**
 * Shared DEMO state, stored only in this browser (localStorage).
 * It does not sync between devices or real users.
 */
export interface DemoState {
  ready: boolean;
  rides: Ride[];
  bookings: Booking[];
  user: User | null;
  accounts: Record<string, DemoAccount>;
  savedPlaces: SavedPlace[];
  offerDraft: Partial<PublishRideInput> | null;
  privacy: { showPhone: boolean; showLastName: boolean; shareTrips: boolean };

  init: () => void;
  signIn: (u: Partial<User> & { role: AccountRole }) => void;
  signOut: () => void;
  updateUser: (patch: Partial<User>) => void;
  book: (rideId: string, seats: number) => Booking;
  cancelBooking: (id: string) => void;
  respondRequest: (id: string, accept: boolean) => void;
  publish: (input: PublishRideInput) => Ride;
  cancelRide: (id: string) => void;
  updateRide: (id: string, patch: Partial<Pick<Ride, "pricePerSeat" | "seatsAvailable" | "departure">>) => void;
  saveDraft: (d: Partial<PublishRideInput> | null) => void;
  addPlace: (label: string, locationId: string) => void;
  removePlace: (id: string) => void;
  setPrivacy: (p: Partial<DemoState["privacy"]>) => void;
  reset: () => void;
}

interface DemoAccount {
  user: User;
  bookings: Booking[];
  rides: Ride[];
  savedPlaces: SavedPlace[];
  offerDraft: Partial<PublishRideInput> | null;
  privacy: DemoState["privacy"];
}

const accountKey = (email: string) => email.trim().toLowerCase();
/** A published ride belongs to the account whose email matches ownerEmail (legacy seed rides have none and are shared). */
export const ownsRide = (r: Ride, email: string) => r.publishedByMe && (!r.ownerEmail || r.ownerEmail === accountKey(email));
function rememberAccount(s: DemoState): Record<string, DemoAccount> {
  if (!s.user) return s.accounts;
  return { ...s.accounts, [accountKey(s.user.email)]: {
    user: s.user, bookings: s.bookings, rides: s.rides.filter((r) => ownsRide(r, s.user!.email)),
    savedPlaces: s.savedPlaces, offerDraft: s.offerDraft, privacy: s.privacy,
  } };
}

let counter = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}${(counter++).toString(36)}`;
const reference = () => `RAAHI-DEMO-${uid("ref").toUpperCase()}`;

function seedState() {
  const rides = makeSeedRides();
  // A few incoming requests on "my" first published ride for the driver demo.
  const mine: Ride = { ...rides[0], departure: "17:30", stops: rides[0].stops.map((s, k) => ({ ...s, time: addMinutes("17:30", Math.round((rides[0].route.durationMin / (rides[0].stops.length - 1)) * k)).time })), id: "r-mine-1", driver: { ...DRIVERS[0], name: "You", id: "me" }, publishedByMe: true };
  const past = rides[8];
  const bookings: Booking[] = [
    { id: "b-past", reference: "RAAHI-DEMO-PAST1", rideId: past.id, rideSnapshot: { ...past, date: todayPlus(-12), status: "completed" }, passengerName: "You", seats: 1, total: past.pricePerSeat, status: "completed", createdAt: todayPlus(-20), mine: true },
    { id: "rq-1", reference: "RYV-DEMO-RQ001", rideId: mine.id, rideSnapshot: mine, passengerName: "Kabir Anand", seats: 1, total: mine.pricePerSeat, status: "pending", createdAt: todayPlus(0), mine: false },
    { id: "rq-2", reference: "RYV-DEMO-RQ002", rideId: mine.id, rideSnapshot: mine, passengerName: "Tara Bose", seats: 2, total: mine.pricePerSeat * 2, status: "confirmed", createdAt: todayPlus(0), mine: false },
  ];
  return { rides: [mine, ...rides], bookings };
}

/** Renew dates only for unchanged public fixtures without any booking history.
 * Existing IDs and all user publications, edited samples and snapshots stay intact.
 */
function refreshUntouchedSamples(s: DemoState): Ride[] {
  const bookedIds = new Set([
    ...s.bookings,
    ...Object.values(s.accounts).flatMap((a) => a.bookings),
  ].map((b) => b.rideId));
  const samples = new Map(makeSeedRides().map((r) => [r.id, r]));
  const now = Date.now();
  let changed = false;
  const rides = s.rides.map((ride) => {
    const sample = samples.get(ride.id);
    if (!sample || ride.publishedByMe || ride.ownerEmail || bookedIds.has(ride.id)) return ride;
    const departure = new Date(`${ride.date}T${ride.departure}:00`).getTime();
    if (!Number.isFinite(departure) || departure > now) return ride;
    // Compare every field except date; unknown or modified fields fail closed.
    const fields = Object.entries(ride);
    if (fields.length !== Object.keys(sample).length || !fields.every(([key, value]) => key === "date" || JSON.stringify(value) === JSON.stringify(sample[key as keyof Ride]))) return ride;
    const nextDate = new Date(`${sample.date}T${sample.departure}:00`).getTime() > now ? sample.date : todayPlus(1);
    changed = true;
    return { ...ride, date: nextDate };
  });
  return changed ? rides : s.rides;
}

const initial = {
  ready: false,
  rides: [] as Ride[],
  bookings: [] as Booking[],
  user: null as User | null,
  accounts: {} as Record<string, DemoAccount>,
  savedPlaces: [
    { id: "sp1", label: "Home", location: LOCATIONS[0] },
    { id: "sp2", label: "University", location: LOCATIONS[1] },
  ],
  offerDraft: null,
  privacy: { showPhone: false, showLastName: true, shareTrips: true },
};

export const useDemo = create<DemoState>()(
  persist(
    (set, get) => ({
      ...initial,
      init: () => {
        if (!get().rides.length) set(seedState());
        set((s) => ({ rides: refreshUntouchedSamples(s), ready: true }));
      },
      signIn: (u) => set((s) => {
        const accounts = rememberAccount(s);
        const email = accountKey(u.email ?? DEMO_USER.email);
        const saved = accounts[email];
        const known = [DEMO_USER, ...DRIVERS].find((p) => accountKey(p.email) === email);
        const fresh: User = {
          id: `demo-${email}`, email, name: email.split("@")[0].replace(/[._-]+/g, " "),
          avatar: "", role: u.role, memberSince: "2026", rating: 0, reviews: [],
          verified: { email: false, phone: false, id: false },
        };
        const user = { ...(saved?.user ?? known ?? fresh), ...u, email };
        const demo = known ? seedState() : null;
        const ownRides = saved?.rides ?? demo?.rides.filter((r) => r.publishedByMe) ?? [];
        // Published rides stamped with an owner email are shared discovery content:
        // keep them across account switches, preferring the live shared version
        // over stale snapshots. Unstamped persona seed rides stay per-account.
        const published = s.rides.filter((r) => r.publishedByMe && r.ownerEmail);
        const mergedPublished = [
          ...ownRides.map((o) => published.find((p) => p.id === o.id) ?? o),
          ...published.filter((p) => !ownRides.some((o) => o.id === p.id)),
        ];
        // Bookings other accounts made on this account's rides arrive as requests.
        const myRideIds = new Set(mergedPublished.filter((r) => ownsRide(r, email)).map((r) => r.id));
        const baseBookings = saved?.bookings ?? demo?.bookings ?? [];
        const incoming = s.bookings
          .filter((b) => b.mine && myRideIds.has(b.rideId) && !baseBookings.some((x) => x.id === b.id))
          .map((b) => ({ ...b, mine: false }));
        return {
          accounts, user,
          rides: [...s.rides.filter((r) => !r.publishedByMe), ...mergedPublished],
          bookings: [...incoming, ...baseBookings],
          savedPlaces: saved?.savedPlaces ?? (known ? initial.savedPlaces : []),
          offerDraft: saved?.offerDraft ?? null,
          privacy: saved?.privacy ?? { ...initial.privacy },
        };
      }),
      signOut: () => set((s) => ({
        accounts: rememberAccount(s), user: null, bookings: [], savedPlaces: [], offerDraft: null,
        privacy: { ...initial.privacy }, rides: s.rides,
      })),
      updateUser: (patch) => set((s) => {
        if (!s.user) return s;
        const next = { ...s, user: { ...s.user, ...patch } };
        return { user: next.user, accounts: rememberAccount(next) };
      }),
      book: (rideId, seats) => {
        const user = get().user;
        if (!user) throw new Error("Please log in to book your ride.");
        const ride = get().rides.find((r) => r.id === rideId);
        if (!ride) throw new Error("This ride no longer exists.");
        if (ride.status !== "scheduled") throw new Error("This ride is not accepting bookings.");
        if (ownsRide(ride, user.email)) throw new Error("You cannot book your own ride.");
        if (new Date(`${ride.date}T${ride.departure}:00`).getTime() <= Date.now()) throw new Error("This ride has already departed.");
        if (!Number.isInteger(seats) || seats < 1 || seats > ride.seatsAvailable) throw new Error(`Choose a whole number of seats, up to ${ride.seatsAvailable}.`);
        const updated = { ...ride, seatsAvailable: ride.seatsAvailable - seats };
        const booking: Booking = {
          id: uid("b"),
          reference: reference(),
          rideId,
          rideSnapshot: updated,
          passengerName: user.name,
          seats,
          total: seats * ride.pricePerSeat,
          status: ride.instantBooking ? "confirmed" : "pending",
          createdAt: new Date().toISOString(),
          mine: true,
        };
        set((s) => ({ rides: s.rides.map((r) => (r.id === rideId ? updated : r)), bookings: [booking, ...s.bookings] }));
        return booking;
      },
      cancelBooking: (id) =>
        set((s) => {
          const b = s.bookings.find((x) => x.id === id);
          if (!s.user || !b || !b.mine || (b.status !== "confirmed" && b.status !== "pending")) return s;
          if (new Date(`${b.rideSnapshot.date}T${b.rideSnapshot.departure}:00`).getTime() <= Date.now()) return s;
          return {
            bookings: s.bookings.map((x) => (x.id === id ? { ...x, status: "cancelled" } : x)),
            rides: s.rides.map((r) => (r.id === b.rideId ? { ...r, seatsAvailable: Math.min(r.seatsTotal, r.seatsAvailable + b.seats) } : r)),
          };
        }),
      respondRequest: (id, accept) =>
        set((s) => {
          const b = s.bookings.find((x) => x.id === id);
          if (!b || b.status !== "pending") return s;
          return {
            bookings: s.bookings.map((x) => (x.id === id ? { ...x, status: accept ? "confirmed" : "cancelled" } : x)),
            rides: s.rides.map((r) => r.id !== b.rideId ? r : b.mine ? (accept ? r : { ...r, seatsAvailable: Math.min(r.seatsTotal, r.seatsAvailable + b.seats) }) : (accept ? { ...r, seatsAvailable: Math.max(0, r.seatsAvailable - b.seats) } : r)),
          };
        }),
      publish: (input) => {
        const o = input.origin ?? getLocation(input.originId);
        const d = input.destination ?? getLocation(input.destinationId);
        if (!o || !d) throw new Error("Choose both locations from the suggestions");
        const route = input.route ?? estimateRoute([o, d]);
        const me = get().user;
        const ride: Ride = {
          id: uid("r"),
          type: route.distanceKm < 60 ? "local" : "intercity",
          driver: { ...DRIVERS[0], id: "me", name: me?.name ?? "You", avatar: me?.avatar ?? DRIVERS[0].avatar, vehicle: input.vehicle, tripsCompleted: 0, rating: me?.rating ?? 5, reviews: [] },
          origin: o,
          destination: d,
          stops: [
            { location: o, time: input.departure, kind: "pickup", note: input.pickupNote },
            { location: d, time: addMinutes(input.departure, route.durationMin).time, kind: "dropoff", note: input.dropoffNote },
          ],
          date: input.date,
          departure: input.departure,
          route,
          pricePerSeat: input.pricePerSeat,
          seatsTotal: input.seats,
          seatsAvailable: input.seats,
          preferences: input.preferences,
          status: "scheduled",
          instantBooking: true,
          publishedByMe: true,
          ownerEmail: me ? accountKey(me.email) : undefined,
        };
        set((s) => ({ rides: [ride, ...s.rides], offerDraft: null }));
        return ride;
      },
      cancelRide: (id) => set((s) => ({ rides: s.rides.map((r) => (r.id === id ? { ...r, status: "cancelled" } : r)) })),
      updateRide: (id, patch) => set((s) => ({ rides: s.rides.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
      saveDraft: (d) => set({ offerDraft: d }),
      addPlace: (label, locationId) => {
        const loc = getLocation(locationId);
        if (loc) set((s) => ({ savedPlaces: [...s.savedPlaces, { id: uid("sp"), label, location: loc }] }));
      },
      removePlace: (id) => set((s) => ({ savedPlaces: s.savedPlaces.filter((p) => p.id !== id) })),
      setPrivacy: (p) => set((s) => ({ privacy: { ...s.privacy, ...p } })),
      reset: () => {
        set({ ...initial, ...seedState(), ready: true });
      },
    }),
    {
      name: "ryvan-demo-v2",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: ({ ready: _r, ...rest }) => rest,
    },
  ),
);

/** Call once on the client after mount. */
export async function hydrateDemo() {
  await useDemo.persist.rehydrate();
  useDemo.getState().init();
}
