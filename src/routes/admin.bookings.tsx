import { createFileRoute } from "@tanstack/react-router";
import { AdminBadge, AdminPageHeader } from "@/components/admin/AdminShell";
import { AdminList } from "@/components/admin/AdminList";
import { adminService, type AdminBooking } from "@/services/adminService";
import { inr, prettyDate } from "@/lib/format";

export const Route = createFileRoute("/admin/bookings")({
  head: () => ({
    meta: [
      { title: "Bookings — RAAHI Admin" },
      { name: "description", content: "All ride booking requests on RAAHI." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Bookings — RAAHI Admin" },
      { property: "og:description", content: "All ride booking requests on RAAHI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

function Page() {
  return (
    <>
      <AdminPageHeader title="Bookings" description="All ride booking requests on RAAHI." />
      <AdminList<AdminBooking>
        queryKey="bookings" fetcher={adminService.bookings} searchPlaceholder="Search booking reference" emptyTitle="No bookings found"
        filter={{ key: "status", label: "Statuses", options: ["pending", "confirmed", "rejected", "cancelled", "completed"] }}
        columns={[
          { header: "Reference", cell: (b) => <span className="font-mono text-xs font-semibold">{b.reference}</span> },
          { header: "Passenger", cell: (b) => b.passenger?.name ?? "—" },
          { header: "Ride", cell: (b) => b.ride ? `${b.ride.from} → ${b.ride.to} · ${prettyDate(b.ride.date)}` : "Ride removed", className: "hidden md:table-cell" },
          { header: "Seats", cell: (b) => b.seats, className: "hidden sm:table-cell" },
          { header: "Total", cell: (b) => inr(b.total), className: "hidden sm:table-cell" },
          { header: "Status", cell: (b) => <AdminBadge value={b.status} /> },
        ]}
      />
    </>
  );
}
