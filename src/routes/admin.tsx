import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin/AdminShell";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin console — RAAHI Admin" },
      { name: "description", content: "Restricted RAAHI administration console." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Admin console — RAAHI Admin" },
      { property: "og:description", content: "Restricted RAAHI administration console." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  return <AdminShell><Outlet /></AdminShell>;
}
