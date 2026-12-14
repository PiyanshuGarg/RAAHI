import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { canReceipt, matchesPayment, paymentLabels, paymentService, type Payment } from '@/services/paymentService';
import { inr } from '@/lib/format';
import { CashConfirmation, PaymentLabel } from './PaymentControls';

export function PaymentDetails({p}:{p:Payment}) {
  return <dl className="grid gap-1 break-words text-sm">
    <div><dt className="inline font-semibold">Booking: </dt><dd className="inline">{p.reference || p.bookingId} · {p.bookingStatus || 'Unavailable'}</dd></div>
    <div><dt className="inline font-semibold">Ride: </dt><dd className="inline">{p.route || 'Unavailable'} {p.date && `· ${p.date} ${p.departure || ''}`}</dd></div>
    <div><dt className="inline font-semibold">Fare: </dt><dd className="inline">{inr(p.amount/100)} · {p.method==='cash'?'Cash':'Razorpay'}</dd></div>
    <div><dt className="inline font-semibold">Payment status: </dt><dd className="inline">{paymentLabels[p.status]}</dd></div>
    {p.paymentId&&<div><dt className="inline font-semibold">Transaction: </dt><dd className="inline">{p.paymentId}</dd></div>}
    {p.orderId&&<div><dt className="inline font-semibold">Order: </dt><dd className="inline">{p.orderId}</dd></div>}
    {p.paidAt&&<div>Verified {new Date(p.paidAt).toLocaleString()}</div>}
    {p.collectedAt&&<div>Driver-confirmed cash collection · {new Date(p.collectedAt).toLocaleString()}</div>}
    {p.refundId&&<div>Refund {p.refundId} · {p.refundStatus} · {inr((p.refundedAmount || 0)/100)} confirmed</div>}
    {p.refundReason&&<div>{p.refundReason}</div>}
    {p.failureReason&&p.status==='failed'&&<div>{p.failureReason}</div>}
  </dl>;
}
function receipt(p:Payment) {
  if(!canReceipt(p))return;
  const title=p.method==='cash'?'Driver-confirmed cash collection — not a Razorpay transaction':'Razorpay payment receipt';
  const content=['RAAHI',title,`Booking: ${p.reference || p.bookingId}`,`Ride: ${p.route || 'Unavailable'} · ${p.date || ''} ${p.departure || ''}`,`Amount: ${inr(p.amount/100)}`,`Status: ${paymentLabels[p.status]}`,p.paymentId&&`Transaction: ${p.paymentId}`,`Confirmed: ${p.collectedAt || p.paidAt}`,p.refundStatus&&`Refund: ${p.refundStatus} · ${inr((p.refundedAmount || 0)/100)} confirmed`].filter(Boolean).join('\n');
  const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a'); link.href=url;link.download=`RAAHI-${p.reference || p.bookingId}.txt`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function PaymentHistory({driver=false,reload=0}:{driver?:boolean;reload?:number}) {
  const [rows,setRows]=useState<Payment[]|null>(null),[error,setError]=useState(''),[filter,setFilter]=useState('all'),[selected,setSelected]=useState<Payment|null>(null),[retry,setRetry]=useState(0);
  useEffect(()=>{let live=true;setError(''); const load=()=> paymentService.list().then(r=>{if(live){setRows(r);setError('');setSelected(p=>p?r.find(x=>x.id===p.id)||null:null);}}).catch(e=>{if(live)setError(e.message);});void load(); const changed = () => void load(); window.addEventListener("raahi:payments-changed", changed); const timer=window.setInterval(()=>{if(!document.hidden)void load();},20000);return()=>{live=false;window.clearInterval(timer); window.removeEventListener("raahi:payments-changed", changed);};},[reload,retry]);
  const visible=rows?.filter(p=>matchesPayment(p,filter));
  return <section className="space-y-4" aria-label={driver?'Passenger payments':'Payment history'}>
    <div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-2xl">{driver?'Passenger payments':'Payment history'}</h2><Button variant="outline" size="sm" onClick={()=>setRetry(n=>n+1)}>Refresh payments</Button></div>
    <label className="flex flex-wrap items-center gap-2 text-sm font-semibold">Filter payments<select className="rounded-md border border-input bg-background px-2 py-1" value={filter} onChange={e=>setFilter(e.target.value)}>{['all','online','cash','paid','pending','failed','refunded'].map(f=><option key={f} value={f}>{f[0].toUpperCase()+f.slice(1)}</option>)}</select></label>
    {error?<p role="alert" className="text-sm text-destructive">{error}</p>:!visible?<p>Loading payments…</p>:!visible.length?<p className="text-sm text-muted-foreground">No matching payments.</p>:<ul className="space-y-3">{visible.map(p=><li key={p.id} className="hairline-card flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="min-w-0"><p className="font-bold">{p.route || p.reference || 'Payment'} {driver&&p.passengerName&&`· ${p.passengerName}`}</p><p className="text-sm text-muted-foreground">{p.date || 'Date unavailable'} {p.departure} · {inr(p.amount/100)} · {p.method==='online'?'Online':'Cash'}</p><PaymentLabel status={p.status}/></div>
      <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={()=>setSelected(p)}>Payment details</Button>{driver&&<CashConfirmation payment={p} onCollected={v=>setRows(r=>r?.map(x=>x.id===v.id?v:x) || [])}/>}</div>
    </li>)}</ul>}
    <Dialog open={Boolean(selected)} onOpenChange={open=>{if(!open)setSelected(null);}}><DialogContent><DialogHeader><DialogTitle>Payment details</DialogTitle><DialogDescription>{selected?.reference || 'Recorded fare payment'}</DialogDescription></DialogHeader>{selected&&<PaymentDetails p={selected}/>}<DialogFooter>{selected&&canReceipt(selected)&&<Button onClick={()=>receipt(selected)}>Download receipt</Button>}</DialogFooter></DialogContent></Dialog>
  </section>;
}
