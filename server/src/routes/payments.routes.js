const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { requireAuth, requireRole, requireAdmin } = require('../middleware/auth');
const ApiError = require('../utils/ApiError');
const AuditLog = require('../models/AuditLog');
const s = require('../services/payments');
const router=express.Router(), admin=express.Router();
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const limit=rateLimit({windowMs:60000,limit:20,standardHeaders:'draft-8',legacyHeaders:false});
router.use(requireAuth);
router.get('/config',(_req,res)=>res.json(s.provider.config()));
router.get('/my',wrap(async(req,res)=>{
  const filter=req.user.role==='driver'?{driver:req.user._id}:{passenger:req.user._id};
  const docs=await s.populate(s.Payment.find(filter).sort({createdAt:-1}).limit(500));
  res.json({payments:docs.map(s.serialize)});
}));
router.get('/:id',wrap(async(req,res)=>{
  const p=await s.populate(s.Payment.findById(s.id(req.params.id)));
  if(!p || ![p.passenger,p.driver].some(u=>s.same(u,req.user._id))) throw new ApiError(404,'Payment not found.');
  res.json({payment:s.serialize(p)});
}));
router.post('/booking/:id/order',requireRole('passenger'),limit,wrap(async(req,res)=>res.json(await s.order(req.params.id,req.user))));
router.post('/booking/:id/verify',requireRole('passenger'),limit,wrap(async(req,res)=>{const p=await s.verify(req.params.id,req.user,req.body);res.json({payment:s.serialize(p)});}));
router.post('/:id/cash-collected',requireRole('driver'),limit,wrap(async(req,res)=>{
  if(req.body?.confirmed!==true) throw new ApiError(400,'Explicit cash collection confirmation is required.');
  res.json({payment:s.serialize(await s.collect(req.params.id,req.user))});
}));
admin.use(requireAdmin);
admin.get('/payments',wrap(async(req,res)=>{
  const filter={};
  if(req.query.method) {if(!['online','cash'].includes(req.query.method)) throw new ApiError(400,'Invalid payment method.');filter.method=req.query.method;}
  if(req.query.status) {if(!s.Payment.schema.path('status').enumValues.includes(req.query.status)) throw new ApiError(400,'Invalid payment status.');filter.status=req.query.status;}
  if(req.query.from || req.query.to) {filter.createdAt={};for(const [q,op] of [['from','$gte'],['to','$lte']]) if(req.query[q]) {const d=new Date(req.query[q]);if(!Number.isFinite(d.getTime())) throw new ApiError(400,'Invalid date.');filter.createdAt[op]=d;}}
  const page=Math.max(1,Math.min(10000,parseInt(req.query.page)||1));
  // Participant search resolves IDs first; regex input is escaped and bounded.
  if(req.query.q) {
    if(typeof req.query.q!=='string' || req.query.q.length>100) throw new ApiError(400,'Invalid search.');
    const q=req.query.q, re=new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i');
    const User=require('../models/User'),Booking=require('../models/Booking');
    const users=await User.find({name:re}).limit(100).distinct('_id');
    const bookings=await Booking.find({reference:re}).limit(100).distinct('_id');
    filter.$or=[{passenger:{$in:users}},{driver:{$in:users}},{booking:{$in:bookings}}];
    if(/^[a-f0-9]{24}$/i.test(q)) filter.$or.push({booking:s.id(q)});
  }
  await new AuditLog({actor:req.user._id,action:'payments_accessed',target:req.user._id}).save();
  const [docs,total,summary]=await Promise.all([s.populate(s.Payment.find(filter).sort({createdAt:-1}).skip((page-1)*50).limit(50)),s.Payment.countDocuments(filter),s.Payment.aggregate([{$group:{_id:{method:'$method',status:'$status'},count:{$sum:1},amount:{$sum:'$amount'}}}])]);
  res.json({payments:docs.map(s.serialize),total,page,summary});
}));
admin.post('/payments/:id/refund',limit,wrap(async(req,res)=>res.json({payment:s.serialize(await s.refund(req.params.id,req.user,req.body?.reason))})));
const webhook=wrap(async(req,res)=>res.json(await s.webhook(req.body,req.headers['x-razorpay-signature'],req.headers['x-razorpay-event-id'])));
module.exports={router,admin,webhook};
