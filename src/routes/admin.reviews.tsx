import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AdminBadge, AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminList } from "@/components/admin/AdminList";
import { ratingService, type AdminReview } from "@/services/ratingService";
import { Stars } from "@/components/ratings/RatingBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/admin/reviews")({
  head: () => ({
    meta: [
      { title: "Reviews moderation — RAAHI Admin" },
      { name: "description", content: "Search, inspect reported and moderate driver reviews on RAAHI." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Reviews moderation — RAAHI Admin" },
      { property: "og:description", content: "Moderate driver reviews on RAAHI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const qc = useQueryClient();
  const [target, setTarget] = useState<AdminReview | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const action = target?.status === "hidden" ? "restore" : "hide";
  const submit = async () => {
    if (!target) return;
    if (reason.trim().length < 3) return toast.error("Give a reason (at least 3 characters).");
    setBusy(true);
    try {
      await ratingService.moderate(target.id, action, reason.trim());
      toast.success(action === "hide" ? "Review hidden" : "Review restored");
      setTarget(null); setReason("");
      await qc.invalidateQueries({ queryKey: ["admin", "reviews"] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Moderation failed"); }
    finally { setBusy(false); }
  };
  return (
    <>
      <AdminPageHeader title="Reviews" description="Driver reviews from completed trips. Hiding keeps the original record and is audit-logged." />
      <AdminList<AdminReview>
        queryKey="reviews" fetcher={ratingService.adminList} searchPlaceholder="Search review text, reviewer or driver" emptyTitle="No reviews found"
        filter={{ key: "status", label: "Reviews", options: ["visible", "hidden", "reported"] }}
        columns={[
          { header: "Rating", cell: (r) => <Stars value={r.rating} /> },
          { header: "Review", cell: (r) => <span className="line-clamp-2 max-w-xs text-sm">{r.comment || <span className="text-muted-foreground">No comment</span>}</span> },
          { header: "Reviewer → Driver", cell: (r) => `${r.reviewer?.name ?? "—"} → ${r.reviewee?.name ?? "—"}`, className: "hidden md:table-cell" },
          { header: "Reports", cell: (r) => r.reportCount, className: "hidden sm:table-cell" },
          { header: "Status", cell: (r) => <AdminBadge value={r.status} /> },
          { header: "Action", cell: (r) => <Button size="sm" variant={r.status === "hidden" ? "outline" : "destructive"} onClick={() => { setTarget(r); setReason(""); }}>{r.status === "hidden" ? "Restore" : "Hide"}</Button> },
        ]}
      />
      <Dialog open={!!target} onOpenChange={(o) => !o && !busy && setTarget(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>{action === "hide" ? "Hide this review?" : "Restore this review?"}</DialogTitle>
            <DialogDescription>{action === "hide" ? "It stops showing publicly and no longer counts toward the driver's rating." : "It shows publicly again and counts toward the driver's rating."} The original review is never changed.</DialogDescription>
          </DialogHeader>
          {target && (
            <div className="space-y-3 text-sm">
              <div className="rounded-xl bg-secondary p-3"><Stars value={target.rating} /><p className="mt-1">{target.comment || "No comment"}</p></div>
              {target.moderation.length > 0 && <ul className="text-xs text-muted-foreground">{target.moderation.map((m, i) => <li key={i}>{new Date(m.at).toLocaleString()} · {m.action}: {m.reason}</li>)}</ul>}
              <div className="space-y-1.5"><Label htmlFor="mod-reason">Reason (recorded in audit log)</Label><Textarea id="mod-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={busy}>Cancel</Button>
            <Button variant={action === "hide" ? "destructive" : "default"} onClick={() => void submit()} disabled={busy}>{busy ? "Saving…" : action === "hide" ? "Hide review" : "Restore review"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
