const mongoose = require("mongoose");
const ApiError = require("../utils/ApiError");
const Trip = require("../models/Trip");
const Location = require("../models/TripLocation");
const Incident = require("../models/EmergencyIncident");
const Booking = require("../models/Booking");
const Ride = require("../models/Ride");
const User = require("../models/User");
const Notification = require("../models/Notification");
const AuditLog = require("../models/AuditLog");
const { transaction } = require("./ratings");
const { notify } = require("./notifications");
const id = (v) => { if (!mongoose.isValidObjectId(v)) throw new ApiError(404, "Trip not found."); return v; };
const same = (a, b) => String(a) === String(b);
const participant = (b, r, u) => same(b.passenger, u) || same(r.driver, u);
const active = (t, b, r) => t?.status === "in_progress" && b.status === "confirmed" && r.status === "scheduled";
const FRESH_MS = 120000;
const reason = (v) => { if (typeof v !== "string" || v.trim().length < 10 || v.trim().length > 300 || /[<>]/.test(v)) throw new ApiError(400, "Give a reason of 10–300 characters without markup."); return v.trim(); };
async function indexes() {
  for (const [m, key] of [[Trip, { booking: 1 }], [Location, { trip: 1 }], [Incident, { trip: 1, reporter: 1, clientId: 1 }]]) {
    let rows; try { rows = await m.collection.indexes(); } catch { rows = []; }
    if (!rows.some((i) => i.unique && JSON.stringify(i.key) === JSON.stringify(key))) throw new ApiError(503, "Tracking setup is incomplete. Run npm run db:indexes:tracking on the server.");
  }
}
async function load(bookingId, userId, session) {
  const b = await Booking.findById(id(bookingId)).session(session || null);
  const r = b && await Ride.findById(b.ride).session(session || null);
  if (!b || !r || !participant(b, r, userId)) throw new ApiError(404, "Trip not found.");
  const t = await Trip.findOne({ booking: b._id }).session(session || null);
  return { b, r, t };
}
async function loadActive(bookingId, userId, session) {
  const data = await load(bookingId, userId, session);
  if (!active(data.t, data.b, data.r)) throw new ApiError(409, "Live tracking is available only during an active trip.");
  return data;
}
async function lock({ b, r, t }, session) {
  // Booking and ride locks serialize GPS/start/end with existing booking mutations.
  const a = await Booking.collection.updateOne({ _id: b._id, status: "confirmed" }, { $set: { updatedAt: new Date() } }, { session });
  const c = await Ride.collection.updateOne({ _id: r._id, status: "scheduled" }, { $set: { updatedAt: new Date() } }, { session });
  if (a.matchedCount !== 1 || c.matchedCount !== 1) throw new ApiError(409, "Trip is no longer eligible.");
  if (t) await Trip.collection.updateOne({ _id: t._id, status: "in_progress" }, { $set: { updatedAt: new Date() } }, { session });
}
async function event(type, t, session, incident) {
  const recipients = [t.passenger, t.driver];
  if (type === "sos_triggered" || type === "sos_cancelled") recipients.push(...(await User.find({ role: "admin" }).select("_id").session(session)).map((u) => u._id));
  const labels = { trip_started: "Trip started", location_sharing_started: "Driver location sharing started", sos_triggered: "In-app SOS alert", sos_cancelled: "SOS alert cancelled" };
  for (const recipient of recipients) {
    const dedupeKey = `${type}:${incident?._id || t._id}:${recipient}`;
    if (await Notification.findOne({ dedupeKey }).session(session)) continue;
    await new Notification({ recipient, type, title: labels[type], message: type === "sos_triggered" ? "A trip participant needs help. This is an in-app alert; emergency services have NOT been contacted." : labels[type], relatedBooking: t.booking, relatedRide: t.ride, dedupeKey }).save({ session });
  }
}
async function start(bookingId, user) {
  await indexes();
  try {
    await transaction(async (session) => {
      const data = await load(bookingId, user._id, session);
      if (!same(data.r.driver, user._id) || user.role !== "driver") throw new ApiError(403, "Only the assigned driver can start this trip.");
      if (data.b.status !== "confirmed" || data.r.status !== "scheduled" || data.t) throw new ApiError(409, "Only an unstarted confirmed booking can start a trip.");
      const departure = new Date(`${data.r.date}T${data.r.departure}:00+05:30`).getTime();
      if (Date.now() < departure - 30 * 60000) throw new ApiError(409, "Trips can start from 30 minutes before departure.");
      await lock(data, session);
      const t = await new Trip({ booking: data.b._id, ride: data.r._id, passenger: data.b.passenger, driver: data.r.driver, status: "in_progress", startedAt: new Date() }).save({ session });
      await event("trip_started", t, session);
    });
  } catch (e) { if (e?.code === 11000) throw new ApiError(409, "Trip already started."); throw e; }
  return snapshot(bookingId, user._id);
}
async function end(bookingId, user) {
  await transaction(async (session) => {
    const data = await loadActive(bookingId, user._id, session);
    if (!same(data.r.driver, user._id) || user.role !== "driver") throw new ApiError(403, "Only the assigned driver can end this trip.");
    await lock(data, session);
    data.t.status = "completed"; data.t.endedAt = new Date(); await data.t.save({ session });
    await Location.collection.deleteOne({ trip: data.t._id }, { session });
    await Booking.collection.updateOne({ _id: data.b._id, status: "confirmed" }, { $set: { status: "completed", updatedAt: new Date() } }, { session });
    for (const recipient of [data.b.passenger, data.r.driver]) await notify({ recipient, type: "trip_completed", ride: data.r, booking: data.b, session });
  });
  stopRoom(bookingId);
  return snapshot(bookingId, user._id);
}
async function stopFor(filter, status, session) {
  const trips = await Trip.find({ ...filter, status: "in_progress" }).session(session || null);
  for (const t of trips) { t.status = status; t.endedAt = new Date(); await t.save(session ? { session } : undefined); await Location.collection.deleteOne({ trip: t._id }, { session }); }
  return trips.map((t) => String(t.booking));
}
function stopRoom(bookingId) { require("./realtime").stopTracking(String(bookingId)); }
function validateGPS(p, previous, now = Date.now()) {
  if (!p || !Number.isFinite(p.latitude) || Math.abs(p.latitude) > 90 || !Number.isFinite(p.longitude) || Math.abs(p.longitude) > 180 || !Number.isFinite(p.accuracy) || p.accuracy < 0 || p.accuracy > 10000 || (p.heading != null && (!Number.isFinite(p.heading) || p.heading < 0 || p.heading >= 360))) throw new ApiError(400, "Invalid GPS coordinates, accuracy or heading.");
  if (typeof p.timestamp !== "number" || !Number.isFinite(p.timestamp) || now - p.timestamp > 30000 || p.timestamp - now > 10000 || (previous && p.timestamp <= new Date(previous.timestamp).getTime())) throw new ApiError(400, "GPS update is stale or out of order.");
  if (previous) {
    const rad = Math.PI / 180, dlat = (p.latitude - previous.latitude) * rad, dlon = (p.longitude - previous.longitude) * rad;
    const h = Math.sin(dlat/2)**2 + Math.cos(p.latitude*rad)*Math.cos(previous.latitude*rad)*Math.sin(dlon/2)**2;
    const meters = 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
    const allowance = 70 * ((p.timestamp - new Date(previous.timestamp).getTime()) / 1000) + p.accuracy + previous.accuracy + 100;
    if (meters > allowance) throw new ApiError(400, "GPS update implies impossible travel speed.");
  }
  return { latitude: p.latitude, longitude: p.longitude, accuracy: p.accuracy, heading: p.heading ?? null, timestamp: new Date(p.timestamp), expiresAt: new Date(now + FRESH_MS) };
}
async function updateLocation(bookingId, user, payload) {
  await transaction(async (session) => {
    const data = await loadActive(bookingId, user._id, session);
    if (!same(data.r.driver, user._id) || user.role !== "driver") throw new ApiError(403, "Only the assigned driver can share GPS.");
    await lock(data, session);
    const prev = await Location.findOne({ trip: data.t._id }).session(session);
    const loc = validateGPS(payload, prev);
    await Location.collection.updateOne({ trip: data.t._id }, { $set: { ...loc, trip: data.t._id } }, { upsert: true, session });
    if (!data.t.sharingStartedAt) { data.t.sharingStartedAt = new Date(); await data.t.save({ session }); await event("location_sharing_started", data.t, session); }
  });
  const data = await loadActive(bookingId, user._id);
  return latest(data.t);
}
async function latest(t) { return t ? Location.findOne({ trip: t._id, expiresAt: { $gt: new Date() } }).select("-_id -trip -expiresAt").lean() : null; }
function incidentJSON(i) { return { id: String(i._id), bookingId: String(i.booking), tripId: String(i.trip), reporterId: String(i.reporter?._id || i.reporter), reporterName: i.reporter?.name || null, status: i.status, location: i.location || null, reason: i.reason || null, createdAt: i.createdAt, handledAt: i.handledAt || null }; }
async function snapshot(bookingId, userId) {
  const { b, r, t } = await load(bookingId, userId);
  const status = r.status === "cancelled" || b.status === "cancelled" ? "cancelled" : t?.status || b.status;
  const incidents = t ? await Incident.find({ trip: t._id }).sort({ createdAt: -1 }).limit(20) : [];
  return { bookingId: String(b._id), reference: b.reference, tripId: t ? String(t._id) : null, status, myRole: same(r.driver, userId) ? "driver" : "passenger", rideId: String(r._id), route: r.route, origin: r.origin, destination: r.destination, startedAt: t?.startedAt || null, location: active(t, b, r) ? await latest(t) : null, incidents: incidents.map(incidentJSON) };
}
async function sos(bookingId, user, clientId) {
  if (typeof clientId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(clientId)) throw new ApiError(400, "A valid request ID is required.");
  await indexes();
  let result;
  await transaction(async (session) => {
    const data = await load(bookingId, user._id, session);
    if (!data.t) throw new ApiError(409, "SOS is available during active trips.");
    const existing = await Incident.findOne({ trip: data.t._id, reporter: user._id, clientId }).session(session);
    if (existing) { result = existing; return; }
    if (!active(data.t, data.b, data.r)) throw new ApiError(409, "SOS is available during active trips.");
    await lock(data, session);
    // Also deduplicate different simultaneous request IDs for the same open alert.
    const open = await Incident.findOne({ trip: data.t._id, reporter: user._id, status: { $in: ["open", "acknowledged"] } }).session(session);
    if (open) { result = open; return; }
    const location = await Location.findOne({ trip: data.t._id, expiresAt: { $gt: new Date() } }).session(session);
    result = await new Incident({ trip: data.t._id, booking: data.b._id, reporter: user._id, clientId, location: location ? { latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracy, timestamp: location.timestamp } : undefined }).save({ session });
    await new AuditLog({ actor: user._id, action: "sos_triggered", target: result._id }).save({ session });
    await event("sos_triggered", data.t, session, result);
  });
  return incidentJSON(result);
}
async function incidentAction(incidentId, user, action, why) {
  const clean = reason(why);
  let result;
  await transaction(async (session) => {
    const i = await Incident.findById(id(incidentId)).session(session);
    if (!i || (action === "cancel" ? !same(i.reporter, user._id) : user.role !== "admin")) throw new ApiError(404, "Incident not found.");
    if (!["open", "acknowledged"].includes(i.status) || (action === "acknowledge" && i.status !== "open")) throw new ApiError(409, "This incident has already been handled.");
    i.status = { cancel: "cancelled", acknowledge: "acknowledged", resolve: "resolved" }[action];
    i.reason = clean; i.handledBy = user._id; i.handledAt = new Date(); await i.save({ session });
    await new AuditLog({ actor: user._id, action: `sos_${action}`, target: i._id, metadata: { reason: clean } }).save({ session });
    if (action === "cancel") { const t = await Trip.findById(i.trip).session(session); await event("sos_cancelled", t, session, i); }
    result = i;
  });
  return incidentJSON(result);
}
module.exports = { Trip, Location, Incident, active, load, loadActive, start, end, snapshot, updateLocation, validateGPS, sos, incidentAction, incidentJSON, stopFor, stopRoom, reason, FRESH_MS };
