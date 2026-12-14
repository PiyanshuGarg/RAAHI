import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const svc = vi.hoisted(() => ({ forBooking: vi.fn(), submit: vi.fn(), summary: vi.fn(), driverReviews: vi.fn(), report: vi.fn() }));
vi.mock("@/services/ratingService", async (orig) => ({ ...(await orig<object>()), ratingService: svc }));

import { RateDriver } from "@/components/ratings/RateDriver";
import { RatingBadge } from "@/components/ratings/RatingBadge";
import { DriverReviews, RatingSummaryView } from "@/components/ratings/DriverReviews";
import { ratingLabel } from "@/services/ratingService";
import type { Booking } from "@/types";

const booking = (status: Booking["status"]) => ({
  id: "b1", reference: "RAH-1", rideId: "r1", seats: 1, total: 220, status, mine: true, createdAt: "", passengerName: "Alice",
  rideSnapshot: { id: "r1", date: "2026-11-10", departure: "09:00", origin: { name: "Chandigarh" }, destination: { name: "Ludhiana" }, driver: { name: "Dev Driver" }, route: { durationMin: 60, isSample: false } },
}) as unknown as Booking;
const review = { id: "v1", rating: 4, comment: "Smooth drive", reviewerName: "Alice S.", reviewerAvatar: "", ride: { id: "r1" }, revieweeId: "d1", createdAt: new Date().toISOString(), mine: true };
afterEach(() => vi.clearAllMocks());

describe("Rate Driver", () => {
  it("eligible completed booking shows Rate Driver", async () => {
    svc.forBooking.mockResolvedValue({ rating: null, eligible: true });
    render(<RateDriver booking={booking("completed")} />);
    expect(await screen.findByRole("button", { name: /Rate Driver/ })).toBeTruthy();
  });

  it.each(["pending", "confirmed", "cancelled", "rejected"] as const)("%s booking does not show Rate Driver", async (status) => {
    svc.forBooking.mockResolvedValue({ rating: null, eligible: false });
    const { container } = render(<RateDriver booking={booking(status)} />);
    await new Promise((r) => setTimeout(r, 10));
    expect(screen.queryByRole("button", { name: /Rate Driver/ })).toBeNull();
    expect(container.textContent).toBe("");
  });

  it("selects stars and submits once, then shows the submitted review", async () => {
    svc.forBooking.mockResolvedValue({ rating: null, eligible: true });
    let resolve!: (v: unknown) => void;
    svc.submit.mockReturnValue(new Promise((r) => { resolve = r; }));
    render(<RateDriver booking={booking("completed")} />);
    fireEvent.click(await screen.findByRole("button", { name: /Rate Driver/ }));
    const submit = screen.getByRole("button", { name: "Submit review" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
    expect(screen.getByRole("radio", { name: "4 stars" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Very good")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Your review/), { target: { value: "Smooth drive" } });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(svc.submit).toHaveBeenCalledTimes(1);
    expect(svc.submit).toHaveBeenCalledWith("b1", 4, "Smooth drive");
    resolve({ rating: review, summary: { count: 1, average: 4, distribution: {} } });
    expect(await screen.findByText("Review submitted")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Rate Driver/ })).toBeNull();
  });

  it("shows server errors without closing", async () => {
    svc.forBooking.mockResolvedValue({ rating: null, eligible: true });
    svc.submit.mockRejectedValue(new Error("You have already reviewed this booking."));
    render(<RateDriver booking={booking("completed")} />);
    fireEvent.click(await screen.findByRole("button", { name: /Rate Driver/ }));
    fireEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit review" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already reviewed");
  });

  it("already-reviewed booking shows the existing review", async () => {
    svc.forBooking.mockResolvedValue({ rating: review, eligible: false });
    render(<RateDriver booking={booking("completed")} />);
    expect(await screen.findByText("Review submitted")).toBeTruthy();
    expect(screen.getByText(/Smooth drive/)).toBeTruthy();
    expect(screen.getByLabelText("4 out of 5 stars")).toBeTruthy();
  });
});

describe("rating summaries", () => {
  it("displays real values", () => {
    render(<RatingBadge average={4.8} count={26} />);
    expect(screen.getByLabelText("Rated 4.8 out of 5 from 26 reviews").textContent).toContain("(26 reviews)");
    expect(ratingLabel(4.8, 26)).toBe("4.8 ★ (26 reviews)");
    render(<RatingSummaryView summary={{ count: 5, average: 4.2, distribution: { 5: 2, 4: 2, 3: 1, 2: 0, 1: 0 } }} />);
    expect(screen.getByTestId("rating-average").textContent).toBe("4.2/5");
  });

  it("empty state never shows a fake rating", () => {
    const { container } = render(<RatingBadge average={0} count={0} emptyLabel="New driver" />);
    expect(container.textContent).toBe("New driver");
    expect(ratingLabel(null, 0)).toBeNull();
    render(<RatingSummaryView summary={{ count: 0, average: null, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } }} />);
    expect(screen.getByText("No ratings yet")).toBeTruthy();
  });

  it("review section loads cards, paginates and uses a mobile-first single column", async () => {
    svc.summary.mockResolvedValue({ count: 2, average: 4.5, distribution: { 5: 1, 4: 1, 3: 0, 2: 0, 1: 0 } });
    svc.driverReviews.mockResolvedValueOnce({ ratings: [review], page: 1, limit: 1, total: 2, hasMore: true })
      .mockResolvedValueOnce({ ratings: [{ ...review, id: "v2", rating: 5, comment: "Lovely" }], page: 2, limit: 1, total: 2, hasMore: false });
    render(<DriverReviews driverId="d1" />);
    expect(await screen.findByText("Smooth drive")).toBeTruthy();
    const list = screen.getByText("Smooth drive").closest("ul")!;
    expect(list.className).toContain("grid");
    expect(list.className).toContain("md:grid-cols-2");
    expect(list.className).not.toMatch(/(^| )grid-cols-2/);
    fireEvent.click(screen.getByRole("button", { name: "Load more reviews" }));
    await waitFor(() => expect(screen.getByText("Lovely")).toBeTruthy());
    expect(svc.driverReviews).toHaveBeenLastCalledWith("d1", 2, "newest");
    expect(screen.queryByRole("button", { name: "Load more reviews" })).toBeNull();
  });
});
