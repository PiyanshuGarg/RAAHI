import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AdminList } from "@/components/admin/AdminList";
import { AdminBadge, AdminPageHeader } from "@/components/admin/AdminShell";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { adminTrackingService, type SOSIncident } from "@/services/trackingService";
export const Route = createFileRoute("/admin/sos-incidents")({ head: () => ({ meta: [{ title: "SOS incidents — RAAHI Admin" }, { name: "description", content: "Authorized emergency incident review and audit-logged response." }, { property: "og:title", content: "SOS incidents — RAAHI Admin" }, { property: "og:description", content: "Private in-app emergency incident management." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }), component: Incidents });
function Incidents() {
  const qc = useQueryClient(); const [target, setTarget] = useState<{ incident: SOSIncident; action: "acknowledge" | "resolve" } | null>(null);
  const [detail, setDetail] = useState<SOSIncident | null>(null); const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async () => { if (!target || busy) return; setBusy(true); try { await adminTrackingService.action(target.incident.id, target.action, reason.trim()); toast.success("Incident updated"); setTarget(null); await qc.invalidateQueries({ queryKey: ["admin", "sos-incidents"] }); } catch (e) { toast.error(e instanceof Error ? e.message : "Action failed"); } finally { setBusy(false); } };
  return <><AdminPageHeader title="SOS incidents" description="In-app alerts only. No external emergency-service dispatch is configured." /><AdminList<SOSIncident> queryKey="sos-incidents" fetcher={adminTrackingService.incidents} searchPlaceholder="Search booking reference" emptyTitle="No SOS incidents" filter={{ key: "status", label: "Incidents", options: ["open", "acknowledged", "resolved", "cancelled"] }} columns={[
    { header: "Booking / time", cell: (i) => <div><p className="break-all font-mono">{i.reference}</p><p className="text-xs">{new Date(i.createdAt).toLocaleString()}</p></div> },
    { header: "Reporter", cell: (i) => i.reporterName || "—" }, { header: "Status", cell: (i) => <AdminBadge value={i.status} /> },
    { header: "Action", cell: (i) => <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setDetail(i)}>Details</Button>{["open", "acknowledged"].includes(i.status) && <Button size="sm" onClick={() => { setTarget({ incident: i, action: i.status === "open" ? "acknowledge" : "resolve" }); setReason(""); }}>{i.status === "open" ? "Acknowledge" : "Resolve"}</Button>}</div> },
  ]} />
  <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}><DialogContent><DialogHeader><DialogTitle>Incident details</DialogTitle><DialogDescription>{detail?.reference} · {detail?.reporterName}</DialogDescription></DialogHeader><p className="capitalize">{detail?.status}</p><p className="break-all text-sm">Trip: {detail?.tripId}</p>{detail?.location ? <div className="text-sm"><p>Captured driver location: {detail.location.latitude.toFixed(6)}, {detail.location.longitude.toFixed(6)}</p><p>Accuracy ±{Math.round(detail.location.accuracy)} m · {new Date(detail.location.timestamp).toLocaleString()}</p></div> : <p>No fresh location was available when SOS was triggered.</p>}<p className="break-words text-sm">{detail?.reason}</p><p className="text-sm text-destructive">Emergency services have NOT been contacted by RAAHI.</p></DialogContent></Dialog>
  <Dialog open={!!target} onOpenChange={(o) => !o && !busy && setTarget(null)}><DialogContent><DialogHeader><DialogTitle>{target?.action === "acknowledge" ? "Acknowledge SOS incident" : "Resolve SOS incident"}</DialogTitle><DialogDescription>Your name, action and reason are saved in the audit log.</DialogDescription></DialogHeader><Label htmlFor="sos-admin-reason">Reason (10–300 characters)</Label><Textarea id="sos-admin-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /><DialogFooter><Button variant="outline" disabled={busy} onClick={() => setTarget(null)}>Cancel</Button><Button disabled={busy || reason.trim().length < 10} onClick={() => void submit()}>{busy ? "Saving…" : "Save action"}</Button></DialogFooter></DialogContent></Dialog></>;
}
