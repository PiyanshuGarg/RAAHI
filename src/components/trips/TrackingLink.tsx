import { Link } from "@tanstack/react-router";
import { Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackingAvailable, trackingEligible } from "@/services/trackingService";
export function TrackingLink({ bookingId, status }: { bookingId: string; status: string }) {
  if (!trackingAvailable() || !trackingEligible(status)) return null;
  return <Button asChild variant="outline" size="sm"><Link to="/trip/$bookingId" params={{ bookingId }}><Navigation className="size-4" />{status === "completed" ? "Trip details" : "Track trip"}</Link></Button>;
}
