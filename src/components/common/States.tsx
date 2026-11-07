import type { ReactNode } from "react";
import { AlertTriangle, Compass } from "lucide-react";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton-shimmer rounded-xl", className)} />;
}

export function RideCardSkeleton() {
  return (
    <div className="hairline-card p-5">
      <div className="flex justify-between"><Skeleton className="h-8 w-40" /><Skeleton className="h-8 w-20" /></div>
      <Skeleton className="mt-5 h-4 w-3/4" />
      <div className="mt-6 flex items-center gap-3"><Skeleton className="size-10 rounded-full" /><Skeleton className="h-4 w-32" /></div>
    </div>
  );
}

export function EmptyState({ title, body, action, icon }: { title: string; body: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-dashed border-border bg-card/60 px-6 py-16 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-accent text-forest">{icon ?? <Compass className="size-6" />}</div>
      <h3 className="mt-5 text-2xl">{title}</h3>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "Something went wrong", body, action }: { title?: string; body: string; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-3xl border border-destructive/30 bg-destructive/5 px-6 py-14 text-center">
      <AlertTriangle className="size-7 text-destructive" />
      <h3 className="mt-4 text-2xl">{title}</h3>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function DemoBadge({ children = "Demo data", className }: { children?: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 rounded-md bg-coral/15 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-coral-foreground", className)}><span className="size-1.5 rounded-full bg-coral" />{children}</span>;
}
