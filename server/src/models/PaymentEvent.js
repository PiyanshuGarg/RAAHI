const mongoose = require('mongoose');
const { text, documentWritesOnly } = require('./fields');
const schema = new mongoose.Schema({ eventId: text(200, true), type: text(100, true), outcome: text(100, true) }, { timestamps: true, strict: 'throw', autoIndex: false });
schema.index({ eventId: 1 }, { unique: true });
documentWritesOnly(schema);
module.exports = mongoose.models.PaymentEvent || mongoose.model('PaymentEvent', schema);
