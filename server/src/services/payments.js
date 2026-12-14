const mongoose = require('mongoose');
const crypto = require('crypto');
const Payment = require('../models/Payment');
const PaymentEvent = require('../models/PaymentEvent');
const Booking = require('../models/Booking');
const Ride = require('../models/Ride');
const Notification = require('../models/Notification');
const AuditLog = require('../models/AuditLog');
const ApiError = require('../utils/ApiError');
const provider = require('./paymentProvider');
const TTL = 15 * 60 * 1000;
const same = (a,b) => String(a?._id || a) === String(b?._id || b);
function id(v) { if (typeof v !== 'string' || !/^[a-f0-9]{24}$/i.test(v)) throw new ApiError(400,'Invalid payment or booking ID.'); return new mongoose.Types.ObjectId(v); }
async function transaction(fn) {
  const s = await mongoose.startSession();
  try { let result; await s.withTransaction(async () => { s.paymentRecipients = new Set(); result = await fn(s); });
    for (const recipient of s.paymentRecipients || []) require("./realtime").paymentChanged(recipient);
    return result; }
  catch(e) { if (e?.code === 11000) throw new ApiError(409,'Payment request already processed. Refresh its status.'); if (/Transaction numbers are only allowed|replica set/i.test(e.message || '')) throw new ApiError(503,'Payments require MongoDB transactions.'); throw e; }
  finally { await s.endSession(); }
}
async function indexes() {
  for (const [model, keys] of [[Payment,['booking','orderId','paymentId']],[PaymentEvent,['eventId']]]) {
    const list = await model.collection.indexes().catch(() => []);
    if (!keys.every((k) => list.some((i) => i.unique && i.key[k] === 1))) throw new ApiError(503,'Payment setup is incomplete. Run npm run db:indexes:payments first.');
  }
}
function paise(total) { const n = Math.round(total * 100); if (!Number.isSafeInteger(n) || n < 100 || Math.abs(n/100-total)>0.000001) throw new ApiError(400,'Invalid server fare.'); return n; }
async function createRecord(b, method, session) {
  await indexes();
  return new Payment({ booking:b._id, passenger:b.passenger, driver:b.driver, method, amount:paise(b.total), status:method === 'cash' ? 'cash_pending' : 'pending', expiresAt: method === 'online' ? new Date(Date.now()+TTL) : undefined }).save({session});
}
const eligible = (b,r) => b.status === 'pending' && r?.status === 'scheduled' && new Date(`${r.date}T${r.departure}:00`) > new Date() && r.seatsAvailable >= b.seats;
async function lock(p,session) {
  await Booking.collection.updateOne({_id:p.booking},{$set:{updatedAt:new Date()}},{session});
  const b = await Booking.findById(p.booking).session(session);
  if (!b) throw new ApiError(404,'Booking not found.');
  await Ride.collection.updateOne({_id:b.ride},{$set:{updatedAt:new Date()}},{session});
  await Payment.collection.updateOne({_id:p._id},{$set:{updatedAt:new Date()}},{session});
  return {b,r:await Ride.findById(b.ride).session(session)};
}
async function notify(p,type,session, suffix='') {
  const title = {payment_success:'Online payment verified',payment_failed:'Online payment unsuccessful',cash_selected:'Cash payment selected',cash_collected:'Cash collection confirmed',refund_initiated:'Refund awaiting confirmation',refund_completed:'Refund confirmed',refund_failed:'Refund failed'}[type];
  const message = {payment_success:'Your fare payment is verified. Driver approval is still required.',payment_failed:'No successful payment was verified. You can retry the existing order.',cash_selected:'Pay the driver directly after completing your trip.',cash_collected:'The assigned driver confirmed receiving your cash payment.',refund_initiated:'Your payment requires a refund. It is not refunded yet.',refund_completed:'Razorpay confirmed processing your refund.',refund_failed:'Your refund failed. Contact RAAHI for review.'}[type];
  for (const recipient of [p.passenger,p.driver]) {
    if (session) { session.paymentRecipients ||= new Set(); session.paymentRecipients.add(String(recipient)); }
    const dedupeKey=`${type}:${p._id}:${suffix}:${recipient}`;
    if (!(await Notification.exists({dedupeKey}).session(session))) await new Notification({recipient,type,title,message,relatedBooking:p.booking,dedupeKey}).save({session});
  }
}
async function owned(bookingId,user,session) { const p = await Payment.findOne({booking:id(bookingId)}).session(session || null); if (!p || !same(p.passenger,user._id)) throw new ApiError(404,'Payment not found.'); return p; }
async function order(bookingId,user) {
  await indexes(); if (!provider.config().enabled) throw new ApiError(503,'Online payments are not configured.');
  const claim=crypto.randomUUID();
  let record = await transaction(async (session) => {
    const p=await owned(bookingId,user,session); const {b,r}=await lock(p,session);
    if (p.method!=='online' || !eligible(b,r) || p.expiresAt <= new Date() || !['pending','processing','failed'].includes(p.status)) throw new ApiError(409,'This booking is not eligible for online payment.');
    if (p.orderId) return p;
    if (p.orderClaim) throw new ApiError(409,'Order creation is awaiting reconciliation. Do not pay a second order.');
    p.orderClaim=claim; p.status='processing'; await p.save({session}); return p;
  });
  if (!record.orderId) {
    // Never put provider I/O inside a transaction retry. Persist the claim first.
    const o = await provider.order({amount:record.amount,currency:record.currency,receipt:String(record._id),notes:{paymentRecord:String(record._id)}});
    if (!o?.id || o.amount!==record.amount || o.currency!==record.currency) throw new ApiError(502,'Razorpay returned an unexpected order. Reconciliation is required.');
    record = await transaction(async(session)=>{ const p=await Payment.findById(record._id).session(session); await lock(p,session); if(p.orderClaim!==claim) throw new ApiError(409,'Order changed.'); p.orderId=o.id; await p.save({session}); return p; });
  }
  return {key:provider.config().key,orderId:record.orderId,amount:record.amount,currency:record.currency,bookingId:String(record.booking)};
}
async function settle(p,entity,session) {
  if (entity.order_id!==p.orderId || entity.amount!==p.amount || entity.currency!==p.currency || !/^pay_[A-Za-z0-9]+$/.test(entity.id || '')) throw new ApiError(400,'Payment does not match the trusted order, amount or currency.');
  const {b,r}=await lock(p,session);
  if (p.paymentId && p.paymentId!==entity.id) throw new ApiError(409,'Another payment is already recorded.');
  if (['paid','refund_pending','partially_refunded','refunded'].includes(p.status)) return p;
  if (entity.status==='captured') {
    p.paymentId=entity.id; p.paidAt=new Date();
    // Capture never allocates seats. Invalid/expired/late captures are money owed back, not confirmed bookings.
    p.status=eligible(b,r) && p.expiresAt>new Date() ? 'paid' : 'refund_pending';
    if(p.status==='refund_pending') p.refundReason='Captured after booking became ineligible or expired.';
    await Booking.collection.updateOne({_id:b._id},{$set:{paymentStatus:p.status,updatedAt:new Date()}},{session});
    await notify(p,p.status==='paid'?'payment_success':'refund_initiated',session);
  } else if (entity.status==='failed') { await Booking.collection.updateOne({_id:b._id},{$set:{paymentStatus:'failed'}},{session}); p.status='failed'; p.failureReason='Razorpay reported an unsuccessful payment attempt.'; await notify(p,'payment_failed',session,entity.id); }
  else throw new ApiError(409,'Payment is not captured yet. Refresh after Razorpay confirmation.');
  await p.save({session}); return p;
}
async function verify(bookingId,user,data) {
  const p=await owned(bookingId,user);
  if(p.method!=='online' || !p.orderId || data?.razorpay_order_id!==p.orderId || !/^pay_[A-Za-z0-9]+$/.test(data?.razorpay_payment_id || '') || !provider.verify(p.orderId,data.razorpay_payment_id,data.razorpay_signature)) throw new ApiError(400,'Invalid payment signature or order.');
  const entity=await provider.payment(data.razorpay_payment_id);
  return transaction(async session=>settle(await Payment.findById(p._id).session(session),entity,session));
}
async function bookingStopped(b,session) {
  const p=await Payment.findOne({booking:b._id}).session(session);
  if(p?.status==='paid') {
    await lock(p,session); p.status='refund_pending'; p.refundReason='Booking cancelled or declined.'; await p.save({session}); await Booking.collection.updateOne({_id:b._id},{$set:{paymentStatus:'refund_pending'}},{session}); await notify(p,'refund_initiated',session); }
}
async function collect(paymentId,user) {
  return transaction(async session=>{
    const p=await Payment.findById(id(paymentId)).session(session);
    if(!p || !same(p.driver,user._id)) throw new ApiError(404,'Payment not found.');
    const {b,r}=await lock(p,session);
    if (!same(r?.driver,user._id) || p.method!=='cash' || p.status!=='cash_pending' || b.status!=='completed') throw new ApiError(409,'Cash can be collected only once, after trip completion.');
    p.status='cash_collected'; p.collectedAt=new Date(); p.collectedBy=user._id; await p.save({session});
    await Booking.collection.updateOne({_id:b._id},{$set:{paymentStatus:'cash_collected'}},{session}); await notify(p,'cash_collected',session); return p;
  });
}
async function refund(paymentId,user,reason) {
  if(typeof reason!=='string' || reason.trim().length<3 || reason.length>300) throw new ApiError(400,'A refund reason of 3–300 characters is required.');
  const p=await transaction(async session=>{
    const p=await Payment.findById(id(paymentId)).session(session); if(!p) throw new ApiError(404,'Payment not found.');
    const {b,r}=await lock(p,session);
    if (p.method!=='online' || !p.paymentId || !['paid','refund_pending'].includes(p.status) || p.refundStatus || (!['cancelled','rejected'].includes(b.status) && r?.status!=='cancelled' && p.status!=='refund_pending')) throw new ApiError(409,'This payment is not eligible for a new refund.');
    p.status='refund_pending'; p.refundStatus='pending'; p.refundReason=reason.trim(); await p.save({session});
    await new AuditLog({actor:user._id,action:'payment_refund',target:p._id,metadata:{reason:reason.trim()}}).save({session}); await notify(p,'refund_initiated',session); return p;
  });
  // receipt lets signed refund webhooks reconcile a response lost after provider acceptance.
  const result=await provider.refund(p.paymentId,{amount:p.amount,receipt:String(p._id),notes:{paymentRecord:String(p._id)}});
  return transaction(async session=>{ const fresh=await Payment.findById(p._id).session(session); await lock(fresh,session); await applyRefund(fresh,result,session); return fresh; });
}
async function applyRefund(p,e,session) {
  if(e.payment_id!==p.paymentId || e.amount!==p.amount || !/^rfnd_[A-Za-z0-9]+$/.test(e.id || '') || (p.refundId && p.refundId!==e.id)) throw new ApiError(400,'Refund does not match the payment.');
  if(p.refundStatus==='processed' || (p.refundStatus==='failed' && e.status==='pending')) return;
  p.refundId=e.id; p.refundStatus=e.status;
  if(e.status==='processed') { p.status='refunded'; p.refundedAmount=e.amount; await notify(p,'refund_completed',session,e.id); }
  else if(e.status==='failed') { p.status='refund_pending'; await notify(p,'refund_failed',session,e.id); }
  else if(e.status!=='pending') throw new ApiError(400,'Unknown refund state.');
  await p.save({session}); await Booking.collection.updateOne({_id:p.booking},{$set:{paymentStatus:p.status}},{session});
}
async function webhook(raw,signature,eventId) {
  if(!provider.webhook(raw,signature)) throw new ApiError(400,'Invalid webhook signature.');
  await indexes(); let payload; try {payload=JSON.parse(raw.toString());} catch {throw new ApiError(400,'Invalid webhook body.');}
  const key= typeof eventId==='string' && eventId.length<=200 ? eventId : crypto.createHash('sha256').update(raw).digest('hex');
  if(await PaymentEvent.exists({eventId:key})) return {duplicate:true};
  // Some order.paid deliveries contain only an order entity. Fetch the captured
  // payment once, outside retried transactions; the order event alone is not proof.
  let orderPayment;
  if(payload.event==='order.paid' && !payload.payload?.payment?.entity) {
    const orderId=payload.payload?.order?.entity?.id;
    if(typeof orderId!=='string' || !/^order_[A-Za-z0-9]+$/.test(orderId)) throw new ApiError(400,'Invalid order event.');
    if(!await Payment.exists({orderId})) throw new ApiError(503,'Payment record not ready; retry delivery.');
    const payments=await provider.orderPayments(orderId);
    orderPayment=payments?.items?.find(e=>e.order_id===orderId && e.status==='captured');
    if(!orderPayment) throw new ApiError(503,'Captured payment not ready; retry delivery.');
  }
  try { return await transaction(async session=>{
    if(await PaymentEvent.exists({eventId:key}).session(session)) return {duplicate:true};
    const e=payload.event?.startsWith('refund.') ? payload.payload?.refund?.entity : (payload.payload?.payment?.entity || orderPayment);
    let p;
    if(payload.event?.startsWith('refund.')) p=e && await Payment.findOne({paymentId:e.payment_id}).session(session);
    else p=e && await Payment.findOne({orderId:e.order_id}).session(session);
    // A webhook may beat order persistence; return retryable error instead of discarding it.
    if(!p && ['payment.captured','payment.failed','order.paid','refund.processed','refund.failed','refund.created'].includes(payload.event)) throw new ApiError(503,'Payment record not ready; retry delivery.');
    if(p && payload.event.startsWith('refund.')) { await lock(p,session); await applyRefund(p,e,session); }
    else if(p && ['payment.captured','payment.failed','order.paid'].includes(payload.event)) await settle(p,e,session);
    await new PaymentEvent({eventId:key,type:payload.event || 'unknown',outcome:p?'processed':'ignored'}).save({session}); return {processed:true};
  }); } catch(e) {if(e.statusCode===409 && await PaymentEvent.exists({eventId:key})) return {duplicate:true}; throw e;}
}
function serialize(p) {
  const b=p.booking?._id ? p.booking : null, r=b?.ride?._id ? b.ride : null;
  return {id:String(p._id),bookingId:String(b?._id || p.booking),reference:b?.reference || null,bookingStatus:b?.status || null,passengerName:p.passenger?.name || null,driverName:p.driver?.name || null,route:r?`${r.origin.name} → ${r.destination.name}`:null,date:r?.date || null,departure:r?.departure || null,method:p.method,status:p.status,amount:p.amount,currency:p.currency,orderId:p.orderId || null,paymentId:p.paymentId || null,paidAt:p.paidAt || null,collectedAt:p.collectedAt || null,collectedBy:p.collectedBy?String(p.collectedBy):null,refundId:p.refundId || null,refundStatus:p.refundStatus || null,refundedAmount:p.refundedAmount,refundReason:p.refundReason || null,failureReason:p.failureReason || null,expiresAt:p.expiresAt || null,createdAt:p.createdAt};
}
const populate = q=>q.populate({path:'booking',populate:{path:'ride'}}).populate('passenger driver','name');
module.exports={Payment,PaymentEvent,provider,TTL,id,same,transaction,indexes,paise,createRecord,order,verify,webhook,collect,refund,serialize,populate,bookingStopped,notify};
