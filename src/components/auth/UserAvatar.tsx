import { useState } from "react";
import type { User } from "@/types";
import { cn } from "@/lib/utils";

export function UserAvatar({ user, className }: { user: User; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const initials = user.name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
  return user.avatar && failedSrc !== user.avatar ? (
    <img src={user.avatar} alt="" onError={() => setFailedSrc(user.avatar)} className={cn("size-8 shrink-0 rounded-full object-cover", className)} />
  ) : (
    <span aria-hidden className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-forest", className)}>{initials}</span>
  );
}