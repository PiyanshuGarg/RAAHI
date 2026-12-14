import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AdminBadge, AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminList } from "@/components/admin/AdminList";
import { adminChatService, type AdminChatReport, type ChatMessage } from "@/services/chatService";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/admin/chat-reports")({
  head: () => ({
    meta: [
      { title: "Chat reports — RAAHI Admin" },
      { name: "description", content: "Review reported RAAHI conversations with an audit-logged reason." },
      { property: "og:title", content: "Chat reports — RAAHI Admin" },
      { property: "og:description", content: "Moderation of reported passenger–driver chats." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatReports,
});

type Mode = "review" | "resolve";

function ChatReports() {
  const qc = useQueryClient();
  const [target, setTarget] = useState<{ report: AdminChatReport; mode: Mode } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [transcript, setTranscript] = useState<{ report: AdminChatReport; messages: ChatMessage[]; passengerId: string; truncated: boolean } | null>(null);

  const fetcher = (q: { page?: number; status?: string }) => adminChatService.list({ page: q.page, status: q.status });
  const submit = async () => {
    if (!target || reason.trim().length < 10) return;
    setBusy(true);
    try {
      if (target.mode === "review") {
        const r = await adminChatService.review(target.report.id, reason.trim());
        setTranscript({ report: target.report, messages: r.messages, passengerId: r.passengerId, truncated: r.truncated });
      } else {
        await adminChatService.resolve(target.report.id, reason.trim());
        toast.success("Report resolved");
        await qc.invalidateQueries({ queryKey: ["admin", "chat-reports"] });
      }
      setTarget(null); setReason("");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Action failed"); }
    finally { setBusy(false); }
  };

  return (
    <>
      <AdminPageHeader title="Chat reports" description="Only conversations a participant has reported appear here. Reading messages requires a reason and is recorded in the audit log." />
      <AdminList<AdminChatReport>
        queryKey="chat-reports" fetcher={fetcher} searchPlaceholder="Reports are listed newest first" emptyTitle="No reported conversations"
        filter={{ key: "status", label: "Reports", options: ["open", "resolved"] }}
        columns={[
          { header: "Reported by", cell: (r) => r.reporter?.name ?? "—" },
          { header: "Reason", cell: (r) => <span className="line-clamp-2 max-w-xs text-sm">{r.reason}</span> },
          { header: "Passenger → Driver", cell: (r) => `${r.passenger?.name ?? "—"} → ${r.driver?.name ?? "—"}`, className: "hidden md:table-cell" },
          { header: "Trip", cell: (r) => (r.route ? `${r.route}${r.date ? ` · ${r.date}` : ""}` : "—"), className: "hidden lg:table-cell" },
          { header: "Status", cell: (r) => <AdminBadge value={r.status} /> },
          { header: "Action", cell: (r) => (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => { setTarget({ report: r, mode: "review" }); setReason(""); }}>Review</Button>
              {r.status === "open" && <Button size="sm" onClick={() => { setTarget({ report: r, mode: "resolve" }); setReason(""); }}>Resolve</Button>}
            </div>
          ) },
        ]}
      />

      <Dialog open={!!target} onOpenChange={(o) => !o && !busy && setTarget(null)}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>{target?.mode === "review" ? "Open this private conversation?" : "Resolve this report?"}</DialogTitle>
            <DialogDescription>{target?.mode === "review" ? "You'll see the messages between the passenger and driver. Your name and reason are saved to the audit log before anything is shown." : "The report is marked resolved. Your reason is saved to the audit log."}</DialogDescription>
          </DialogHeader>
          {target && <p className="rounded-xl bg-secondary p-3 text-sm"><span className="font-semibold">Report:</span> {target.report.reason}</p>}
          <div className="space-y-1.5"><Label htmlFor="chat-mod-reason">Moderation reason (10–300 characters)</Label><Textarea id="chat-mod-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={busy}>Cancel</Button>
            <Button onClick={() => void submit()} disabled={busy || reason.trim().length < 10}>{busy ? "Saving…" : target?.mode === "review" ? "Log reason and open" : "Resolve report"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!transcript} onOpenChange={(o) => !o && setTranscript(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Reported conversation</DialogTitle>
            <DialogDescription>{transcript?.report.passenger?.name ?? "Passenger"} and {transcript?.report.driver?.name ?? "driver"}{transcript?.report.route ? ` · ${transcript.report.route}` : ""}. This view was audit-logged.</DialogDescription>
          </DialogHeader>
          {transcript && (transcript.messages.length === 0 ? <p className="text-sm text-muted-foreground">No messages in this conversation.</p> : (
            <ol className="space-y-2 text-sm">
              {transcript.truncated && <li className="text-xs text-muted-foreground">Showing the latest 200 messages.</li>}
              {transcript.messages.map((m) => (
                <li key={m.id} className="rounded-xl bg-secondary p-3">
                  <p className="text-xs font-semibold text-muted-foreground">{m.senderId === transcript.passengerId ? transcript.report.passenger?.name ?? "Passenger" : transcript.report.driver?.name ?? "Driver"} · {new Date(m.createdAt).toLocaleString()}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words">{m.text}</p>
                </li>
              ))}
            </ol>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
