import { api } from '@/lib/api';
import { config } from '@/lib/config';
export type PaymentMethod = 'online' | 'cash';
export const paymentLabels = {pending:'Awaiting payment',processing:'Awaiting verification',paid:'Online payment verified',failed:'Payment failed',cash_pending:'Cash pending collection',cash_collected:'Cash collected',refund_pending:'Refund pending',partially_refunded:'Partially refunded',refunded:'Refunded'} as const;
export type PaymentStatus = keyof typeof paymentLabels;
export interface Payment {
  id:string; bookingId:string; reference:string|null; bookingStatus:string|null; passengerName:string|null; driverName:string|null;
  route:string|null; date:string|null; departure:string|null; method:PaymentMethod; status:PaymentStatus; amount:number; currency:'INR';
  orderId:string|null; paymentId:string|null; paidAt:string|null; collectedAt:string|null; refundId:string|null; refundStatus:string|null;
  refundedAmount:number; refundReason:string|null; failureReason:string|null; expiresAt:string|null; createdAt:string;
}
export interface AdminPayments { payments:Payment[]; total:number; page:number; summary:{_id:{method:PaymentMethod;status:PaymentStatus};count:number;amount:number}[] }
export interface CheckoutResult { razorpay_order_id:string; razorpay_payment_id:string; razorpay_signature:string }
interface Order {key:string;orderId:string;bookingId:string;amount:number;currency:'INR'}
function real<T>(path:string, json?:unknown) {
  if(config.useMock) return Promise.reject(new Error('Payments require the RAAHI server.'));
  return api<T>(path,json===undefined?undefined:{method:'POST',json});
}
export const paymentService = {
  config:()=>real<{enabled:boolean;mode:'test'|'live'}>('/payments/config'),
  list:async()=> (await real<{payments:Payment[]}>('/payments/my')).payments,
  order:(booking:string)=>real<Order>(`/payments/booking/${encodeURIComponent(booking)}/order`,{}),
  verify:async(booking:string,data:CheckoutResult)=>(await real<{payment:Payment}>(`/payments/booking/${encodeURIComponent(booking)}/verify`,data)).payment,
  collect:async(id:string)=>(await real<{payment:Payment}>(`/payments/${encodeURIComponent(id)}/cash-collected`,{confirmed:true})).payment,
  admin:(q:URLSearchParams)=>real<AdminPayments>(`/admin/payments?${q}`),
  refund:(id:string,reason:string)=>real<{payment:Payment}>(`/admin/payments/${encodeURIComponent(id)}/refund`,{reason}),
};
export function canCheckout(b:{status:string;paymentMethod?:PaymentMethod;paymentStatus?:PaymentStatus}, active:boolean) {
  return active && b.status==='pending' && b.paymentMethod==='online' && ['pending','processing','failed'].includes(b.paymentStatus ?? '');
}
export const canCollect = (p:Pick<Payment,'method'|'bookingStatus'|'status'>) => p.method==='cash' && p.bookingStatus==='completed' && p.status==='cash_pending';
export const canReceipt = (p:Pick<Payment,'method'|'paidAt'|'status'>) => p.method==='cash' ? p.status==='cash_collected' : Boolean(p.paidAt);
export function matchesPayment(p:Pick<Payment,'method'|'status'>, filter:string) {
  if(filter==='all') return true;
  if(filter==='pending') return ['pending','processing','cash_pending','refund_pending'].includes(p.status);
  if(filter==='paid') return ['paid','cash_collected'].includes(p.status);
  if(filter==='refunded') return ['refunded','partially_refunded'].includes(p.status);
  return p.method===filter || p.status===filter;
}
export function adminPaymentQuery(filters:Record<string,string>,page:number) {
  const query=new URLSearchParams({page:String(page)});
  for(const [key,value] of Object.entries(filters)) if(value.trim()) query.set(key, key==='to'?`${value}T23:59:59.999+05:30`:key==='from'?`${value}T00:00:00+05:30`:value.trim());
  return query;
}

type Checkout = {open():void; on(event:'payment.failed',fn:()=>void):void};
type CheckoutConstructor = new (options:{key:string;order_id:string;amount:number;currency:string; name:string; handler:(r:CheckoutResult)=>void;modal:{ondismiss:()=>void}}) => Checkout;
let scriptPromise:Promise<CheckoutConstructor>|undefined;
function loadCheckout() {
  const current=()=>(window as Window & {Razorpay?:CheckoutConstructor}).Razorpay;
  const loaded=current(); if(loaded) return Promise.resolve(loaded);
  if(!scriptPromise) scriptPromise=new Promise<CheckoutConstructor>((resolve,reject)=>{
    const script=document.createElement('script'); script.src='https://checkout.razorpay.com/v1/checkout.js'; script.async=true;
    const fail=()=>{clearTimeout(timer);script.remove();reject(new Error('Razorpay Checkout could not load. Please try again.'));};
    const timer=window.setTimeout(fail,12000);
    script.onload=()=>{const ctor=current();if(!ctor){fail();return;}clearTimeout(timer);resolve(ctor);};
    script.onerror=fail;document.head.append(script);
  }).catch((e)=>{scriptPromise=undefined;throw e;});
  return scriptPromise;
}
export async function runCheckout(bookingId:string,onStage?:(stage:'opening'|'verifying')=>void) {
  const Checkout=await loadCheckout();
  const order=await paymentService.order(bookingId);
  onStage?.('opening');
  const result=await new Promise<CheckoutResult>((resolve,reject)=>{
    let failed=false;
    const checkout=new Checkout({ key:order.key,order_id:order.orderId,amount:order.amount,currency:order.currency,name:'RAAHI',handler:resolve,
      modal:{ondismiss:()=>reject(new Error(failed?'Razorpay reported a failed attempt. Refresh payment status before retrying.':'Checkout closed. Refresh payment status before retrying.'))} });
    checkout.on('payment.failed',()=>{failed=true;}); checkout.open();
  });
  onStage?.('verifying');
  return paymentService.verify(bookingId,result);
}
