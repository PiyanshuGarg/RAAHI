import { createFileRoute } from "@tanstack/react-router";
import { AdminBadge, AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminList } from "@/components/admin/AdminList";
import { adminService, type AdminUser } from "@/services/adminService";
import { prettyDate } from "@/lib/format";

export const Route = createFileRoute("/admin/drivers")({
  head: () => ({
    meta: [
      { title: "Drivers — RAAHI Admin" },
      { name: "description", content: "Accounts with the driver role." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Drivers — RAAHI Admin" },
      { property: "og:description", content: "Accounts with the driver role." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <AdminPageHeader title="Drivers" description="Accounts with the driver role." />
      <AdminList<AdminUser>
        queryKey="drivers" fetcher={adminService.users} fixed={{ role: "driver" }}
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
