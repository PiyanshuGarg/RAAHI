import { useEffect, useState } from "react";
import { Flag, Star } from "lucide-react";
import { toast } from "sonner";
import { ratingService, type RatingSummary, type Review, type ReviewSort } from "@/services/ratingService";
import { Stars } from "@/components/ratings/RatingBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/common/States";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDemo } from "@/store/demoStore";

export function RatingSummaryView({ summary }: { summary: RatingSummary }) {
  if (!summary.count || summary.average == null) {
    return <div className="rounded-2xl bg-secondary p-5 text-center"><p className="font-display text-2xl">No ratings yet</p><p className="mt-1 text-sm text-muted-foreground">New driver — reviews appear after completed trips.</p></div>;
  }
  return (
    <div className="grid gap-5 rounded-2xl bg-secondary p-5 sm:grid-cols-[auto_1fr] sm:items-center">
      <div className="text-center sm:pr-4">
        <p className="font-display text-5xl leading-none" data-testid="rating-average">{summary.average.toFixed(1)}<span className="text-xl text-muted-foreground">/5</span></p>
        <Stars value={Math.round(summary.average)} className="mt-2" />
        <p className="mt-1 text-sm text-muted-foreground">{summary.count} review{summary.count === 1 ? "" : "s"}</p>
      </div>
      <ul className="space-y-1.5" aria-label="Rating distribution">
        {([5, 4, 3, 2, 1] as const).map((n) => {
          const c = summary.distribution[n] ?? 0;
          const pct = summary.count ? Math.round((c / summary.count) * 100) : 0;
          return (
            <li key={n} className="flex items-center gap-2 text-xs">
              <span className="flex w-7 items-center gap-0.5 font-semibold">{n}<Star className="size-3 fill-coral text-coral" aria-hidden /></span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-background"><span className="block h-full rounded-full bg-forest" style={{ width: `${pct}%` }} /></span>
              <span className="w-6 text-right text-muted-foreground">{c}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Real reviews section for a driver (summary, distribution, cards, load more). */
export function DriverReviews({ driverId, title = "Reviews" }: { driverId: string; title?: string }) {
  const user = useDemo((s) => s.user);
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [items, setItems] = useState<Review[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [sort, setSort] = useState<ReviewSort>("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    Promise.all([ratingService.summary(driverId), ratingService.driverReviews(driverId, 1, sort)])
      .then(([s, p]) => { if (!alive) return; setSummary(s); setItems(p.ratings); setPage(1); setHasMore(p.hasMore); })
      .catch((e) => alive && setError(e instanceof Error ? e.message : "Couldn't load reviews."))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [driverId, sort, reload]);

  const more = async () => {
    try { const p = await ratingService.driverReviews(driverId, page + 1, sort); setItems((x) => [...x, ...p.ratings]); setPage(page + 1); setHasMore(p.hasMore); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't load more reviews."); }
  };
  const report = async (r: Review) => {
    const reason = window.prompt("Why should an admin look at this review?");
    if (!reason) return;
    try { await ratingService.report(r.id, reason); toast.success("Reported — an admin will review it."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't report this review."); }
  };

  return (
    <section id="reviews" className="scroll-mt-24" aria-labelledby="reviews-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="reviews-title" className="text-xl">{title}</h3>
        {summary && summary.count > 1 && (
          <Select value={sort} onValueChange={(v) => setSort(v as ReviewSort)}>
            <SelectTrigger className="w-40 rounded-xl" aria-label="Sort reviews"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="newest">Newest</SelectItem><SelectItem value="highest">Highest rated</SelectItem><SelectItem value="lowest">Lowest rated</SelectItem></SelectContent>
          </Select>
        )}
      </div>
      <div className="mt-4 space-y-4">
        {loading ? <><Skeleton className="h-32" /><Skeleton className="h-20" /></>
          : error ? <p role="alert" className="text-sm text-destructive">{error} <Button size="sm" variant="outline" className="ml-2" onClick={() => setReload((n) => n + 1)}>Retry</Button></p>
          : summary && (
            <>
              <RatingSummaryView summary={summary} />
              {items.length > 0 && (
                <ul className="grid gap-3 md:grid-cols-2">
                  {items.map((r) => (
                    <li key={r.id} className="rounded-xl border border-border p-4 text-sm">
                      <div className="flex items-center gap-2">
                        {r.reviewerAvatar ? <img src={r.reviewerAvatar} alt="" className="size-8 rounded-full object-cover" /> : <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-xs font-bold text-forest" aria-hidden>{r.reviewerName.charAt(0)}</span>}
                        <div className="min-w-0 flex-1"><p className="truncate font-bold">{r.reviewerName}</p><p className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{r.ride.from ? ` · ${r.ride.from} → ${r.ride.to}` : ""}</p></div>
                        <Stars value={r.rating} />
                      </div>
                      {r.comment && <p className="mt-2 whitespace-pre-line break-words text-muted-foreground">{r.comment}</p>}
                      {user && !user.demo && !r.mine && (
                        <button type="button" onClick={() => void report(r)} className="mt-2 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive"><Flag className="size-3" />Report</button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {hasMore && <Button variant="outline" onClick={() => void more()}>Load more reviews</Button>}
            </>
          )}
      </div>
    </section>
  );
}
