import { useRef, useState } from 'react';
import { Banknote, CreditCard } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { canCollect, paymentLabels, paymentService, runCheckout, type Payment, type PaymentMethod, type PaymentStatus } from '@/services/paymentService';
import { inr } from '@/lib/format';

export function PaymentChoice({value,onChange,online}:{value:PaymentMethod;onChange:(m:PaymentMethod)=>void;online:boolean}) {
  return <fieldset className="mt-5 space-y-2"><legend className="mb-2 text-sm font-bold">Payment method</legend>
    {([{id:'online',label:'Pay Online',hint:online?'Secure Razorpay Checkout. Driver approval is still required.':'Online payments are not configured.',Icon:CreditCard},{id:'cash',label:'Pay Cash',hint:'Pay the driver directly after the trip.',Icon:Banknote}] as const).map(({id,label,hint,Icon})=>
      <label key={id} className={`flex items-start gap-2 rounded-lg border p-3 ${value===id?'border-primary bg-accent/50':'border-border'} ${id==='online'&&!online?'opacity-60':'cursor-pointer'}`}>
        <input className="mt-1 accent-primary" type="radio" name="payment-method" value={id} checked={value===id} disabled={id==='online'&&!online} onChange={()=>onChange(id)} />
        <Icon className="mt-0.5 size-4 shrink-0 text-primary"/><span><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
      </label>)}
  </fieldset>;
}
export function PaymentLabel({status}:{status:PaymentStatus}) {
  const success=['paid','cash_collected','refunded'].includes(status);
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${success?'bg-accent text-foreground':status==='failed'?'bg-destructive/10 text-destructive':'bg-secondary text-secondary-foreground'}`}>{paymentLabels[status]}</span>;
}
export function CheckoutButton({bookingId,onRefresh}:{bookingId:string;onRefresh:()=>Promise<void>}) {
  const busy=useRef(false);
  const [stage,setStage]=useState(''); const [error,setError]=useState('');
  const run=async()=>{if(busy.current)return;busy.current=true;setError('');setStage('Preparing checkout…');
    try{await runCheckout(bookingId,s=>setStage(s==='opening'?'Checkout open…':'Verifying payment…'));}
    catch(e){setError(e instanceof Error?e.message:'Payment could not be verified.');}
    finally{try{await onRefresh();}catch{setError('Could not refresh the payment status.');}busy.current=false;setStage('');}
  };
  return <div className="space-y-2"><div className="flex flex-wrap gap-2"><Button disabled={Boolean(stage)} onClick={()=>void run()}>{stage || (error?'Retry online payment':'Open Razorpay Checkout')}</Button><Button variant="outline" disabled={Boolean(stage)} onClick={()=>void onRefresh().catch(()=>setError('Could not refresh the payment status.'))}>Refresh status</Button></div>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}</div>;
}
export function CashConfirmation({payment,onCollected}:{payment:Payment;onCollected:(p:Payment)=>void}) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''); const lock=useRef(false);
  if(!canCollect(payment)) return null;
  const confirm=async()=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{const result=await paymentService.collect(payment.id);setOpen(false);onCollected({...payment,...result,route:payment.route,reference:payment.reference,passengerName:payment.passengerName,driverName:payment.driverName,date:payment.date,departure:payment.departure,bookingStatus:payment.bookingStatus});}catch(e){setError(e instanceof Error?e.message:'Could not record collection.');}finally{lock.current=false;setBusy(false);}};
  return <><Button size="sm" variant="outline" onClick={()=>setOpen(true)}>Confirm Cash Received</Button><Dialog open={open} onOpenChange={o=>{if(!busy)setOpen(o);}}><DialogContent><DialogHeader><DialogTitle>Confirm cash received?</DialogTitle><DialogDescription>Record {inr(payment.amount/100)} received directly from {payment.passengerName || 'the passenger'}. Only confirm after receiving the money.</DialogDescription></DialogHeader>{error&&<p role="alert" className="text-sm text-destructive">{error}</p>}<DialogFooter><Button variant="outline" disabled={busy} onClick={()=>setOpen(false)}>Back</Button><Button disabled={busy} onClick={()=>void confirm()}>{busy?'Recording…':'Record cash collection'}</Button></DialogFooter></DialogContent></Dialog></>;
}
