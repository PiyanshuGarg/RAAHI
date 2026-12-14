import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Car, LockKeyhole } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useDemo } from "@/store/demoStore";
import { AUTH_MESSAGES } from "@/lib/auth";
import { config } from "@/lib/config";
import { Skeleton } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import type { AccountRole } from "@/types";

/**
 * Client-side route guard for the DEMO auth adapter.
 *
 * - Waits for the persisted demo session to rehydrate (refresh-safe).
 * - Guests are redirected to /login with the current URL preserved in
 *   `?redirect=` so they return here after signing in.
 * - If `role` is set, a signed-in user with a different role sees a polished
 *   "driver account needed" screen with a path to switch (demo onboarding).
 *
 * NOT a security boundary — the future Express backend must re-validate every
 * protected request server-side.
 */
export function RequireAuth({
  role,
  message,
  children,
}: {
  role?: AccountRole;
  message?: string;
  children: React.ReactNode;
}) {
  const ready = useDemo((s) => s.ready);
  const stored = useDemo((s) => s.user);
  // In real mode a local demo identity never counts as signed in.
  const user = stored && (config.useMock || !stored.demo) ? stored : null;
  const updateUser = useDemo((s) => s.updateUser);
  const navigate = useNavigate();
  const href = useRouterState({ select: (s) => s.location.href });

  const needsLogin = ready && !user;
  const sent = useRef(false);
  useEffect(() => {
    // Fire exactly once: re-running while the navigation is in flight would
    // nest the login URL inside its own `redirect` param endlessly.
    if (needsLogin && !sent.current && !href.startsWith("/login") && !href.startsWith("/signup")) {
      sent.current = true;
      navigate({
        to: "/login",
        search: { redirect: href, message: message ?? AUTH_MESSAGES.dashboard },
        replace: true,
      });
    }
  }, [needsLogin, href, message, navigate]);

  if (!ready || !user) {
    return (
      <div className="container-r space-y-4 pb-24 pt-28">
        <Skeleton className="h-14 w-1/2" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (role && user.role !== role) {
    return (
      <div className="container-r grid min-h-[70vh] place-items-center pb-24 pt-28">
        <div className="max-w-md text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent text-forest"><Car className="size-7" /></div>
          <h1 className="mt-6 text-4xl font-normal">This area is for drivers.</h1>
          <p className="mt-3 text-muted-foreground">
            You're signed in as a passenger. To publish rides and manage bookings you need a driver account.
            Driver verification stays separate — switching here is for demo testing only and does not verify you.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {config.useMock && <Button
              size="lg"
              onClick={() => {
                updateUser({ role: "driver" });
                toast.success("Switched to a driver account (demo)");
              }}
            >
              Continue as a driver (demo)
            </Button>}
            <Button asChild size="lg" variant="outline"><Link to="/dashboard">Back to my trips</Link></Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

/** Small inline lock notice reused where a guest hits a protected action. */
export function LoginRequiredNote({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-2 rounded-xl bg-accent/60 px-3 py-2 text-xs font-semibold text-forest">
      <LockKeyhole className="size-3.5" />{text}
    </p>
  );
}
