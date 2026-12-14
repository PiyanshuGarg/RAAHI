import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, CalendarCheck, Car, Clock, Route as RouteIcon, UserRound, Users, XCircle } from "lucide-react";
import type { ReactNode } from "react";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { ErrorState, Skeleton } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { adminService } from "@/services/adminService";

export const Route = createFileRoute("/admin/dashboard")({
  head: () => ({
    meta: [
      { title: "Overview — RAAHI Admin" },
      { name: "description", content: "Live RAAHI platform statistics from the database." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Overview — RAAHI Admin" },
      { property: "og:description", content: "Live RAAHI platform statistics from the database." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminDashboard,
});

function Stat({ label, value, icon, note }: { label: string; value: number | null; icon: ReactNode; note?: string }) {
  return (
    <div className="rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between text-sm text-muted-foreground">{label}<span className="text-primary">{icon}</span></div>
      <p className="mt-3 font-display text-3xl">{value === null ? "—" : value.toLocaleString("en-IN")}</p>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function AdminDashboard() {
  const { data, isPending, isError, error, refetch } = useQuery({ queryKey: ["admin", "stats"], queryFn: adminService.stats, retry: false });
  const v = data?.verifications;
  const verifNote = v && !v.available ? "Verification system not set up yet" : undefined;
  return (
    <>
      <AdminPageHeader title="Overview" description="Counts are read live from your database." />
      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : isError ? (
        <ErrorState body={(error as Error).message} action={<Button variant="outline" onClick={() => void refetch()}>Try again</Button>} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Total users" value={data.totalUsers} icon={<Users className="size-4" />} note={`${data.admins} admin account(s)`} />
          <Stat label="Passengers" value={data.passengers} icon={<UserRound className="size-4" />} />
          <Stat label="Drivers" value={data.drivers} icon={<Car className="size-4" />} />
          <Stat label="Pending verifications" value={v?.pending ?? null} icon={<Clock className="size-4" />} note={verifNote} />
          <Stat label="Verified drivers" value={v?.approved ?? null} icon={<BadgeCheck className="size-4" />} note={verifNote} />
          <Stat label="Rejected applications" value={v?.rejected ?? null} icon={<XCircle className="size-4" />} note={verifNote} />
          <Stat label="Published rides" value={data.totalRides} icon={<RouteIcon className="size-4" />} note={`${data.scheduledRides} scheduled`} />
          <Stat label="Bookings" value={data.totalBookings} icon={<CalendarCheck className="size-4" />} note={`${data.pendingBookings} awaiting driver`} />
        </div>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        <Button asChild variant="outline"><Link to="/admin/users">Browse users</Link></Button>
        <Button asChild variant="outline"><Link to="/admin/rides">Browse rides</Link></Button>
        <Button asChild variant="outline"><Link to="/admin/bookings">Browse bookings</Link></Button>
      </div>
    </>
  );
}
