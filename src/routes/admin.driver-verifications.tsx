import { createFileRoute } from "@tanstack/react-router";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AdminList } from "@/components/admin/AdminList";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DocumentPreview } from "@/components/verification/DocumentPreview";
import { verificationService, type VerificationApplication } from "@/services/verificationService";

export const Route = createFileRoute("/admin/driver-verifications")({
  head: () => ({
    meta: [
      { title: "Driver verifications — RAAHI Admin" },
      { name: "description", content: "Review driver licence and RC submissions." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Driver verifications — RAAHI Admin" },
      { property: "og:description", content: "Review driver licence and RC submissions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const [selected, setSelected] = useState<VerificationApplication | null>(null);
  const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const client = useQueryClient();
  async function review(decision: "approved" | "rejected") {
    const revision = selected?.revisions.at(-1);
    if (!selected?.id || !revision || busy) return;
    if (decision === "rejected" && !reason.trim()) { setError("Enter a rejection reason."); return; }
    setBusy(true); setError("");
    try { await verificationService.review(selected.id, revision.number, decision, reason); setSelected(null); toast.success(`Verification ${decision}`); await client.invalidateQueries({ queryKey: ["admin"] }); }
    catch (e) { setError(e instanceof Error ? e.message : "Review failed."); } finally { setBusy(false); }
  }
  return (
    <>
      <AdminPageHeader title="Driver verifications" description="Review driver licence and RC submissions." />
      <AdminList queryKey="verifications" fetcher={verificationService.list} searchPlaceholder="Search driver name or email" filter={{ key: "status", label: "Verification status", options: ["pending", "approved", "rejected"] }} emptyTitle="No verification applications" columns={[
        { header: "Driver", cell: row => <><p className="font-semibold">{row.driver?.name}</p><p className="text-muted-foreground">{row.driver?.email}</p></> },
        { header: "Vehicle", cell: row => { const vehicle = row.revisions.at(-1)?.vehicle; return vehicle ? `${vehicle.make} ${vehicle.model} · ${vehicle.plate}` : "—"; } },
        { header: "Status", cell: row => <span className="capitalize">{row.status}</span> },
        { header: "Submitted", cell: row => { const at = row.revisions.at(-1)?.submittedAt; return at ? new Date(at).toLocaleString() : "—"; } },
        { header: "Application", cell: row => <Button variant="outline" size="sm" onClick={() => { setSelected(row); setReason(""); setError(""); }}>Review application</Button> },
      ]} />
      <Dialog open={!!selected} onOpenChange={open => { if (!open && !busy) setSelected(null); }}><DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{selected?.driver?.name} · verification</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{selected?.driver?.email} · {selected?.driver?.phone || "No phone provided"}</p>
        {selected?.revisions.map(r => <section key={r.number} className="border-t border-border py-4"><h3 className="text-xl">Submission {r.number} · {r.status}</h3><p className="mt-2 text-sm">{r.vehicle.make} {r.vehicle.model} · {r.vehicle.color} · {r.vehicle.year} · {r.vehicle.plate} · {r.vehicle.seats} seats</p><p className="text-sm text-muted-foreground">Submitted {new Date(r.submittedAt).toLocaleString()}{r.reviewedAt && ` · Reviewed ${new Date(r.reviewedAt).toLocaleString()}`}{r.reviewedBy && ` · Admin ${r.reviewedBy}`}</p>{r.rejectionReason && <p className="mt-2 text-destructive">{r.rejectionReason}</p>}<div className="mt-3 flex flex-wrap gap-3"><DocumentPreview id={r.licence} label={`Driving licence · ${r.number}`} /><DocumentPreview id={r.rc} label={`Vehicle RC · ${r.number}`} /></div></section>)}
        {selected?.status === "pending" && <div className="space-y-3 border-t border-border pt-4"><Label htmlFor="rejection-reason">Rejection reason (required to reject)</Label><Textarea id="rejection-reason" value={reason} maxLength={1000} disabled={busy} onChange={e => setReason(e.target.value)} />{error && <p role="alert" className="text-destructive">{error}</p>}<div className="flex flex-wrap gap-3"><Button variant="destructive" disabled={busy} onClick={() => void review("rejected")}>Reject application</Button><Button disabled={busy} onClick={() => void review("approved")}>{busy ? "Saving…" : "Approve application"}</Button></div></div>}
      </DialogContent></Dialog>
    </>
  );
}
