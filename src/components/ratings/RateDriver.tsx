import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Star } from "lucide-react";
import type { Booking } from "@/types";
import { MAX_COMMENT, ratingService, type Review } from "@/services/ratingService";
import { StarInput, Stars } from "@/components/ratings/RatingBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { prettyDate } from "@/lib/format";

const WORDS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

/** Rate Driver action for one completed booking; shows the existing review once submitted. */
export function RateDriver({ booking }: { booking: Booking }) {
  const [state, setState] = useState<{ loading: boolean; review: Review | null; eligible: boolean; error?: string }>({ loading: true, review: null, eligible: false });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    ratingService.forBooking(booking.id)
      .then((r) => alive && setState({ loading: false, review: r.rating, eligible: r.eligible }))
      .catch((e) => alive && setState({ loading: false, review: null, eligible: false, error: e instanceof Error ? e.message : "Couldn't load review" }));
    return () => { alive = false; };
  }, [booking.id]);

  if (booking.status !== "completed") return null;
  if (state.loading) return <span className="text-xs text-muted-foreground">Checking review…</span>;
  if (state.review) {
    return (
      <div className="w-full rounded-xl bg-secondary p-3 text-sm sm:w-64" data-testid="existing-review">
        <p className="flex items-center gap-1.5 font-bold text-forest"><CheckCircle2 className="size-4" />Review submitted</p>
        <Stars value={state.review.rating} className="mt-1" />
        {state.review.comment && <p className="mt-1 line-clamp-3 text-muted-foreground">"{state.review.comment}"</p>}
      </div>
    );
  }
  if (state.error) return <span className="text-xs text-destructive">{state.error}</span>;
  if (!state.eligible) return null;
  return (
    <>
      <Button size="sm" variant="lime" onClick={() => setOpen(true)}><Star />Rate Driver</Button>
      <RateDialog booking={booking} open={open} onOpenChange={setOpen} onDone={(review) => { setState({ loading: false, review, eligible: false }); setOpen(false); }} />
    </>
  );
}

export function RateDialog({ booking, open, onOpenChange, onDone }: { booking: Booking; open: boolean; onOpenChange: (o: boolean) => void; onDone: (r: Review) => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const r = booking.rideSnapshot;
  const submit = async () => {
    if (sending.current) return;
    if (rating < 1) return setError("Choose 1 to 5 stars.");
    if (comment.length > MAX_COMMENT) return setError(`Keep your review under ${MAX_COMMENT} characters.`);
    if (/[<>]/.test(comment)) return setError("Please remove < and > characters.");
    sending.current = true; setBusy(true); setError(null);
    try {
      const res = await ratingService.submit(booking.id, rating, comment);
      toast.success("Thanks — your review was submitted.");
      onDone(res.rating);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't submit your review.");
    } finally { sending.current = false; setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="rounded-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-normal">Rate {r.driver.name}</DialogTitle>
          <DialogDescription>{r.origin.name} → {r.destination.name} · {prettyDate(r.date)} · {r.departure}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <StarInput value={rating} onChange={(v) => { setRating(v); setError(null); }} disabled={busy} />
            <p className="mt-1 h-5 text-sm font-semibold text-forest">{WORDS[rating]}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="review-comment">Your review <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Textarea id="review-comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={MAX_COMMENT} rows={4} disabled={busy}
              placeholder="How was the drive, punctuality and company?" className="rounded-xl" />
            <p className="text-right text-xs text-muted-foreground">{comment.length}/{MAX_COMMENT}</p>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Not now</Button>
          <Button onClick={() => void submit()} disabled={busy || rating < 1}>{busy ? "Submitting…" : "Submit review"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
