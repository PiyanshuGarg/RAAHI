import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DocumentPreview } from "@/components/verification/DocumentPreview";
import { useDriverVerification } from "@/components/verification/VerificationStatus";
import { verificationService, type VerificationVehicle } from "@/services/verificationService";
import { config } from "@/lib/config";

export const Route = createFileRoute("/driver_/verification")({
  head: () => ({ meta: [{ title: "Driver verification — RAAHI" }, { name: "description", content: "Submit and track your private driver licence and vehicle RC verification." }, { property: "og:title", content: "Driver verification — RAAHI" }, { property: "og:description", content: "Private driver document submission and review status." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: () => <RequireAuth role="driver"><VerificationPage /></RequireAuth>,
});
function VerificationPage() {
  const { data, isPending, error, refetch } = useDriverVerification(); const client = useQueryClient();
  const [licence, setLicence] = useState<File | null>(null); const [rc, setRc] = useState<File | null>(null);
  const [uploaded, setUploaded] = useState<{ licence?: string; rc?: string }>({});
  const [busy, setBusy] = useState(false); const [failure, setFailure] = useState("");
  const [vehicle, setVehicle] = useState<VerificationVehicle>({ make: "", model: "", color: "", year: new Date().getFullYear(), plate: "", seats: 4 });
  const latest = data?.revisions.at(-1);
  useEffect(() => { if (latest) setVehicle(latest.vehicle); }, [latest]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy || !licence || !rc) return;
    setBusy(true); setFailure("");
    try {
      const l = uploaded.licence || (await verificationService.upload("licence", licence)).id; setUploaded(p => ({ ...p, licence: l }));
      const r = uploaded.rc || (await verificationService.upload("rc", rc)).id; setUploaded(p => ({ ...p, rc: r }));
      await verificationService.submit(l, r, { ...vehicle, plate: vehicle.plate.trim().toUpperCase() });
      setUploaded({}); setLicence(null); setRc(null); toast.success("Verification submitted for admin review"); await client.invalidateQueries({ queryKey: ["verification"] });
    } catch (e) { setFailure(e instanceof Error ? e.message : "Submission failed."); } finally { setBusy(false); }
  }
  return <div className="container-r pb-24 pt-28"><p className="eyebrow text-coral">Driver workspace</p><h1 className="mt-2 text-4xl">Driver verification</h1>
    {config.useMock ? <p className="mt-6 text-destructive">Driver verification requires the RAAHI server. No demo applications are created.</p>
      : error ? <div className="mt-6" role="alert"><p>{error.message}</p><Button variant="outline" onClick={() => void refetch()}>Try again</Button></div>
      : isPending ? <p className="mt-6" role="status">Loading your application…</p> : <>
        <section className="mt-8 border-b border-border pb-6"><h2 className="text-2xl capitalize">{data?.status.replaceAll("_", " ")}</h2>
          {latest?.rejectionReason && <p className="mt-2 text-destructive">Rejection reason: {latest.rejectionReason}</p>}
          <p className="mt-2 text-muted-foreground">{data?.status === "approved" ? "Your verification is approved. You may publish rides." : data?.status === "pending" ? "Your documents are waiting for an administrator’s review." : "Driving licence and vehicle registration are required before you can publish rides."}</p>
          {latest && <div className="mt-4 flex flex-wrap gap-3"><DocumentPreview id={latest.licence} label="Driving licence" /><DocumentPreview id={latest.rc} label="Vehicle RC" /></div>}
        </section>
        {(!data || ["not_submitted", "rejected"].includes(data.status)) && <form onSubmit={submit} className="mt-8 max-w-3xl space-y-6">
          <h2 className="text-2xl">{data?.status === "rejected" ? "Correct and resubmit" : "Submit your documents"}</h2>
          <div className="grid gap-5 sm:grid-cols-2">{(["licence", "rc"] as const).map(kind => <div key={kind}><Label htmlFor={kind}>{kind === "licence" ? "Driving licence" : "Vehicle RC"}</Label><Input id={kind} type="file" accept="application/pdf,image/jpeg,image/png" required disabled={busy} className="mt-2" onChange={e => { const file = e.target.files?.[0] || null; if (kind === "licence") setLicence(file); else setRc(file); setUploaded(p => ({ ...p, [kind]: undefined })); }} /></div>)}</div>
          <p className="text-sm text-muted-foreground">PDF, JPG or PNG · maximum 5 MiB each · private documents</p>
          <div className="grid gap-5 sm:grid-cols-2">{(["make", "model", "color", "plate", "year", "seats"] as const).map(key => <div key={key}><Label htmlFor={`vehicle-${key}`} className="capitalize">{key === "seats" ? "Total vehicle seats" : key}</Label><Input id={`vehicle-${key}`} required disabled={busy} value={vehicle[key]} type={key === "year" || key === "seats" ? "number" : "text"} min={key === "seats" ? 1 : key === "year" ? 1886 : undefined} max={key === "seats" ? 6 : key === "year" ? 9999 : undefined} maxLength={key === "plate" ? 32 : 80} className="mt-2" onChange={e => setVehicle(v => ({ ...v, [key]: key === "year" || key === "seats" ? Number(e.target.value) : e.target.value }))} /></div>)}</div>
          {failure && <p role="alert" className="text-destructive">{failure}</p>}
          <Button type="submit" disabled={busy || !licence || !rc}>{busy ? "Uploading and submitting…" : "Submit verification"}</Button>
        </form>}
        <section className="mt-10"><h2 className="text-2xl">Verification history</h2>{!data?.revisions.length ? <p className="mt-3 text-muted-foreground">No applications submitted yet.</p> : <ol className="mt-4 divide-y divide-border">{[...data.revisions].reverse().map(r => <li key={r.number} className="py-5"><div className="flex flex-wrap justify-between gap-3"><h3 className="text-lg">Submission {r.number} · {r.status}</h3><span className="text-sm text-muted-foreground">{new Date(r.submittedAt).toLocaleString()}</span></div><p className="mt-2 text-sm">{r.vehicle.make} {r.vehicle.model} · {r.vehicle.plate}</p>{r.reviewedAt && <p className="text-sm text-muted-foreground">Reviewed {new Date(r.reviewedAt).toLocaleString()}</p>}{r.rejectionReason && <p className="mt-2 text-destructive">{r.rejectionReason}</p>}<div className="mt-3 flex gap-3"><DocumentPreview id={r.licence} label={`Licence · submission ${r.number}`} /><DocumentPreview id={r.rc} label={`RC · submission ${r.number}`} /></div></li>)}</ol>}</section>
      </>}
  </div>;
}