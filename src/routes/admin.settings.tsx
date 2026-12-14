import { createFileRoute } from "@tanstack/react-router";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { useDemo } from "@/store/demoStore";
import { config } from "@/lib/config";

export const Route = createFileRoute("/admin/settings")({
  head: () => ({
    meta: [
      { title: "Settings — RAAHI Admin" },
      { name: "description", content: "Your admin account and console connection details." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Settings — RAAHI Admin" },
      { property: "og:description", content: "Your admin account and console connection details." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  const user = useDemo((s) => s.user);
  return (
    <>
      <AdminPageHeader title="Settings" description="Your admin account and console connection details." />
      <dl className="grid max-w-xl gap-4 rounded-2xl border bg-card p-6 text-sm">
        <div><dt className="text-muted-foreground">Signed in as</dt><dd className="font-semibold">{user?.name} · {user?.email}</dd></div>
        <div><dt className="text-muted-foreground">Server</dt><dd className="font-semibold">{config.useMock ? "Not connected" : config.apiBaseUrl}</dd></div>
        <div><dt className="text-muted-foreground">Adding admins</dt><dd>New admin accounts can only be created from the server with the admin setup script. They can't be created from this console or the public sign-up page.</dd></div>
      </dl>
    </>
  );
}
