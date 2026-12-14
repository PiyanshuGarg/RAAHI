const Notification = require("../models/Notification");

const route = (ride) => (ride?.origin?.name && ride?.destination?.name ? `${ride.origin.name} → ${ride.destination.name}` : "your ride");
const when = (ride) => (ride?.date ? ` on ${ride.date}${ride.departure ? ` at ${ride.departure}` : ""}` : "");

const TEMPLATES = {
  booking_requested: (r) => ["Booking request sent", `Your request for ${route(r)}${when(r)} is waiting for driver approval.`],
  booking_request_received: (r, b, name) => ["New booking request", `${name || "A passenger"} requested ${b.seats} seat(s) on ${route(r)}${when(r)}.`],
  booking_confirmed: (r) => ["Booking confirmed", `The driver accepted your booking for ${route(r)}${when(r)}.`],
  booking_rejected: (r) => ["Booking declined", `The driver declined your request for ${route(r)}${when(r)}.`],
  booking_cancelled: (r, b, name, mine) => mine
    ? ["Booking cancelled", `You cancelled your booking for ${route(r)}${when(r)}.`]
    : ["Booking cancelled", `${name || "A passenger"} cancelled ${b.seats} seat(s) on ${route(r)}${when(r)}.`],
  ride_completed: (r) => ["Trip completed", `Your driver marked ${route(r)}${when(r)} as completed. You can now rate your driver.`],
  trip_completed: (r) => ["Trip completed", `Your trip on ${route(r)} has ended. Live location sharing has stopped.`],
  review_received: (r, b, name) => ["New review", `${name || "A passenger"} reviewed your ride ${route(r)}${when(r)}.`],
  ride_cancelled: (r) => ["Ride cancelled", `The driver cancelled ${route(r)}${when(r)}. Your booking is no longer active.`],
};

/**
 * Create one notification for a real backend event. Call only after (or inside
 * the transaction of) the successful operation. The dedupe key makes the call
 * idempotent, so a retried transaction or request never creates a duplicate.
 */
async function notify({ recipient, type, ride, booking, actorName, selfAction = false, session }) {
  const dedupeKey = `${type}:${booking ? booking._id : ride._id}:${recipient}`;
  const existing = await Notification.findOne({ dedupeKey }).session(session || null);
  if (existing) return existing;
  const [title, message] = TEMPLATES[type](ride, booking || {}, actorName, selfAction);
  return new Notification({
    recipient, type, title, message, dedupeKey,
    relatedBooking: booking?._id, relatedRide: ride?._id,
  }).save(session ? { session } : undefined);
}

function serializeNotification(doc) {
  return {
    id: String(doc._id), type: doc.type, title: doc.title, message: doc.message,
    bookingId: doc.relatedBooking ? String(doc.relatedBooking) : null,
    rideId: doc.relatedRide ? String(doc.relatedRide) : null,
    verificationId: doc.relatedVerification ? String(doc.relatedVerification) : null,
    isRead: Boolean(doc.isRead), createdAt: new Date(doc.createdAt).toISOString(),
  };
}

module.exports = { notify, serializeNotification };
