import { createFileRoute } from "@tanstack/react-router";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminList } from "@/components/admin/AdminList";
import { verificationService } from "@/services/verificationService";

export const Route = createFileRoute("/admin/audit-logs")({
  head: () => ({
    meta: [
      { title: "Audit logs — RAAHI Admin" },
      { name: "description", content: "A record of important admin and verification actions." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Audit logs — RAAHI Admin" },
      { property: "og:description", content: "A record of important admin and verification actions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <AdminPageHeader title="Audit logs" description="A record of important admin and verification actions." />
      <AdminList queryKey="audit-logs" fetcher={verificationService.logs} searchPlaceholder="Search action" emptyTitle="No audit events" columns={[
        { header: "Timestamp", cell: row => new Date(row.createdAt).toLocaleString() },
        { header: "Actor", cell: row => row.actor?.name || "Deleted account" },
        { header: "Action", cell: row => row.action.replaceAll("_", " ") },
        { header: "Target", cell: row => <span className="break-all font-mono text-xs">{row.target}</span> },
        { header: "Details", cell: row => [row.metadata?.revision ? `Submission ${row.metadata.revision}` : "", row.metadata?.documentKind || "", row.metadata?.reason ? `Reason: ${row.metadata.reason}` : ""].filter(Boolean).join(" · ") || "—" },
      ]} />
    </>
  );
}
