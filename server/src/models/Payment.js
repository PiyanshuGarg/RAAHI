const mongoose = require('mongoose');
const { text, count, documentWritesOnly } = require('./fields');
const schema = new mongoose.Schema({
  booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
  passenger: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  method: { type: String, enum: ['online', 'cash'], required: true },
  status: { type: String, enum: ['pending','processing','paid','failed','cash_pending','cash_collected','refund_pending','partially_refunded','refunded'], required: true },
  amount: count(0, Number.MAX_SAFE_INTEGER), currency: { type: String, enum: ['INR'], default: 'INR' },
  orderId: text(100), paymentId: text(100), orderClaim: text(100), expiresAt: Date,
  paidAt: Date, collectedAt: Date, collectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  refundId: text(100), refundStatus: { type: String, enum: ['pending','processed','failed'] },
  refundedAmount: { ...count(0, Number.MAX_SAFE_INTEGER, false), default: 0 }, refundReason: text(300), failureReason: text(300),
}, { timestamps: true, strict: 'throw', autoIndex: false });
schema.index({ booking: 1 }, { unique: true });
schema.index({ orderId: 1 }, { unique: true, partialFilterExpression: { orderId: { $type: 'string' } } });
schema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } } });
schema.index({ passenger: 1, createdAt: -1 });
schema.index({ driver: 1, status: 1 });
schema.index({ status: 1, createdAt: -1 });
documentWritesOnly(schema);
module.exports = mongoose.models.Payment || mongoose.model('Payment', schema);
