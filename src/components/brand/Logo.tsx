import { cn } from "@/lib/utils";

/** RAAHI mark: a road curve that becomes an "R" (Raahi) swoosh with a destination dot. */
export function Logo({ className, tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  return (
    <span className={cn("inline-flex items-center gap-2", tone === "light" ? "text-on-image" : "text-forest", className)}>
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect width="32" height="32" rx="9" className="fill-current" />
        <path d="M9 24V9.5h7.2a4.6 4.6 0 0 1 0 9.2H12.5L21 24" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={tone === "light" ? "stroke-forest" : "stroke-ivory"} />
        <circle cx="23.5" cy="9.5" r="2.4" className="fill-lime" />
      </svg>
      <span className="font-display text-[1.35rem] font-semibold tracking-[0.08em]">RAAHI</span>
    </span>
  );
}
