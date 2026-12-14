const Razorpay = require('razorpay');
const { validatePaymentVerification, validateWebhookSignature } = require('razorpay/dist/utils/razorpay-utils');
const ApiError = require('../utils/ApiError');
function config() {
  const key = process.env.RAZORPAY_KEY_ID || '', secret = process.env.RAZORPAY_KEY_SECRET || '';
  // Live is opt-in AND requires live keys; never automatically activate money movement.
  const enabled = Boolean(key && secret && (key.startsWith('rzp_test_') || (process.env.RAZORPAY_MODE === 'live' && key.startsWith('rzp_live_'))));
  return { enabled, key: enabled ? key : null, mode: key.startsWith('rzp_live_') ? 'live' : 'test' };
}
function client() {
  if (!config().enabled) throw new ApiError(503, 'Online payments are not configured. Choose cash or contact RAAHI.');
  return new Razorpay({ key_id: process.env.RAZORPAY_KEY_ID, key_secret: process.env.RAZORPAY_KEY_SECRET });
}
async function safe(fn) {
  try { return await fn(client()); }
  catch (e) { if (e instanceof ApiError) throw e; throw new ApiError(502, 'Razorpay did not confirm the request. Refresh the payment status; do not create a second payment.'); }
}
module.exports = {
  config,
  order: (p) => safe((c) => c.orders.create(p)),
  payment: (id) => safe((c) => c.payments.fetch(id)),
  orderPayments: (id) => safe((c) => c.orders.fetchPayments(id)),
  refund: (id, data) => safe((c) => c.payments.refund(id, data)),
  verify: (order, payment, signature) => /^[a-f0-9]{64}$/i.test(signature || '') && validatePaymentVerification({ order_id: order, payment_id: payment }, signature, process.env.RAZORPAY_KEY_SECRET),
  webhook: (body, signature) => Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) && /^[a-f0-9]{64}$/i.test(signature || '') && validateWebhookSignature(body, signature, process.env.RAZORPAY_WEBHOOK_SECRET),
};
