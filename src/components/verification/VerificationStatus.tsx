import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, ShieldCheck } from "lucide-react";
import { config } from "@/lib/config";
import { useDemo } from "@/store/demoStore";
import { Button } from "@/components/ui/button";
import { verificationService } from "@/services/verificationService";

export function useDriverVerification() {
  const user = useDemo(s => s.user);
  return useQuery({ queryKey: ["verification", user?.id], queryFn: verificationService.mine, enabled: !config.useMock && user?.role === "driver", retry: false, refetchOnWindowFocus: true });
}
export function VerificationStatus() {
  const { data, isPending, error, refetch } = useDriverVerification();
  if (config.useMock) return null;
  return <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
    <div className="flex items-center gap-3"><ShieldCheck className="size-6 text-primary" /><div><h2 className="text-xl">Driver verification</h2>
      <p className="text-sm text-muted-foreground">{error ? error.message : isPending ? "Loading verification…" : data?.status === "approved" ? "Approved · eligible to publish rides" : data?.status === "pending" ? "Pending admin review · publishing unavailable" : data?.status === "rejected" ? "Rejected · corrected documents needed" : "Not submitted · verification required to publish"}</p></div></div>
    {error && <Button variant="outline" onClick={() => void refetch()}>Try again</Button>}
    <Button variant="outline" asChild><Link to="/driver/verification"><BadgeCheck />View verification</Link></Button>
  </div>;
}