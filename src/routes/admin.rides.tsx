import { createFileRoute } from "@tanstack/react-router";
import { AdminBadge, AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminList } from "@/components/admin/AdminList";
import { adminService, type AdminRide } from "@/services/adminService";
import { inr, prettyDate } from "@/lib/format";

export const Route = createFileRoute("/admin/rides")({
  head: () => ({
    meta: [
      { title: "Rides — RAAHI Admin" },
      { name: "description", content: "All published rides on RAAHI." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Rides — RAAHI Admin" },
      { property: "og:description", content: "All published rides on RAAHI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <AdminPageHeader title="Rides" description="All published rides on RAAHI." />
      <AdminList<AdminRide>
        queryKey="rides" fetcher={adminService.rides} searchPlaceholder="Search origin or destination" emptyTitle="No rides found"
        filter={{ key: "status", label: "Statuses", options: ["scheduled", "cancelled", "completed"] }}
        columns={[
          { header: "Route", cell: (r) => <span className="font-semibold">{r.from} → {r.to}</span> },
          { header: "Driver", cell: (r) => r.driver?.name ?? "—" },
          { header: "Departs", cell: (r) => `${prettyDate(r.date)} · ${r.departure}`, className: "hidden md:table-cell" },
          { header: "Seats", cell: (r) => `${r.seatsAvailable}/${r.seatsTotal}`, className: "hidden sm:table-cell" },
          { header: "Fare", cell: (r) => inr(r.pricePerSeat), className: "hidden sm:table-cell" },
          { header: "Status", cell: (r) => <AdminBadge value={r.status} /> },
        ]}
      />
    </>
  );
}
