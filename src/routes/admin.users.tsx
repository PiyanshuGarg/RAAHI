import { createFileRoute } from "@tanstack/react-router";
import { AdminBadge, AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminList } from "@/components/admin/AdminList";
import { adminService, type AdminUser } from "@/services/adminService";
import { prettyDate } from "@/lib/format";

export const Route = createFileRoute("/admin/users")({
  head: () => ({
    meta: [
      { title: "Users — RAAHI Admin" },
      { name: "description", content: "Every RAAHI account, read from the database." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Users — RAAHI Admin" },
      { property: "og:description", content: "Every RAAHI account, read from the database." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <AdminPageHeader title="Users" description="Every RAAHI account, read from the database." />
      <AdminList<AdminUser>
        queryKey="users" fetcher={adminService.users} filter={{ key: "role", label: "Roles", options: ["passenger", "driver", "admin"] }}
        searchPlaceholder="Search name or email" emptyTitle="No accounts found"
        columns={[
          { header: "Name", cell: (u) => <span className="font-semibold">{u.name}</span> },
          { header: "Email", cell: (u) => u.email },
          { header: "Role", cell: (u) => <AdminBadge value={u.role} /> },
          { header: "Vehicle", cell: (u) => u.vehicle ? [u.vehicle.make, u.vehicle.model, u.vehicle.plate].filter(Boolean).join(" · ") : "—", className: "hidden md:table-cell" },
          { header: "Joined", cell: (u) => prettyDate(u.createdAt.slice(0, 10)), className: "hidden sm:table-cell" },
        ]}
      />
    </>
  );
}
