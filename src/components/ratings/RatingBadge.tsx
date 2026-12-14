import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** Real rating or an honest "No ratings yet" — never a fake default star. */
export function RatingBadge({ average, count, className, emptyLabel = "No ratings yet" }: { average: number | null | undefined; count: number | null | undefined; className?: string; emptyLabel?: string }) {
  if (!count || average == null || average <= 0) {
    return <span className={cn("inline-flex items-center gap-1 text-muted-foreground", className)}>{emptyLabel}</span>;
  }
  return (
    <span className={cn("inline-flex items-center gap-1", className)} aria-label={`Rated ${average.toFixed(1)} out of 5 from ${count} review${count === 1 ? "" : "s"}`}>
      <Star className="size-3.5 fill-coral text-coral" aria-hidden /><span className="font-bold text-foreground">{average.toFixed(1)}</span>
      <span className="text-muted-foreground">({count} review{count === 1 ? "" : "s"})</span>
    </span>
  );
}

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex", className)} aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={cn("size-3.5", n <= value ? "fill-coral text-coral" : "text-border")} />)}
    </span>
  );
}

export function StarInput({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" aria-label="Your rating" className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`} disabled={disabled}
          onClick={() => onChange(n)}
          className="rounded-lg p-1.5 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
          <Star className={cn("size-8", n <= value ? "fill-coral text-coral" : "text-muted-foreground/40")} />
        </button>
      ))}
    </div>
  );
}
