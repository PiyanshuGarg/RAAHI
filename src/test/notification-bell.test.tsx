import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
const svc = vi.hoisted(() => ({ list: vi.fn(), unreadCount: vi.fn(), markRead: vi.fn(), markAllRead: vi.fn() }));
vi.mock("@/services/notificationService", async (orig) => ({ ...(await orig<object>()), notificationService: svc }));

import { NotificationBell, POLL_MS } from "@/components/layout/NotificationBell";
import { signalNotificationsChanged } from "@/services/notificationService";

const n = (over = {}) => ({ id: "n1", type: "booking_confirmed", title: "Booking confirmed", message: "Accepted", bookingId: "b1", rideId: "r1", isRead: false, createdAt: new Date().toISOString(), ...over });
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

describe("NotificationBell", () => {
  it("shows the unread count, polls, refreshes on booking actions and stops after unmount", async () => {
    vi.useFakeTimers();
    svc.unreadCount.mockResolvedValue(3);
    const { unmount } = render(<NotificationBell role="passenger" />);
    await act(async () => {});
    expect(screen.getByLabelText("Notifications, 3 unread")).toBeTruthy();
    expect(svc.unreadCount).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(POLL_MS); });
    expect(svc.unreadCount).toHaveBeenCalledTimes(2);
    await act(async () => { signalNotificationsChanged(); });
    expect(svc.unreadCount).toHaveBeenCalledTimes(3);
    unmount();
    await act(async () => { vi.advanceTimersByTime(POLL_MS * 3); signalNotificationsChanged(); });
    expect(svc.unreadCount).toHaveBeenCalledTimes(3);
  });

  it("loads on open, marks read, and navigates to the ride", async () => {
    svc.unreadCount.mockResolvedValue(1);
    svc.list.mockResolvedValue({ notifications: [n()], unreadCount: 1, hasMore: false });
    svc.markRead.mockResolvedValue({ unreadCount: 0 });
    render(<NotificationBell role="passenger" />);
    fireEvent.click(await screen.findByLabelText("Notifications, 1 unread"));
    fireEvent.click(await screen.findByText("Booking confirmed"));
    await waitFor(() => expect(svc.markRead).toHaveBeenCalledWith("n1"));
    expect(navigate).toHaveBeenCalledWith({ to: "/ride/$rideId", params: { rideId: "r1" } });
  });

  it("shows an empty state, and an error with retry", async () => {
    svc.unreadCount.mockResolvedValue(0);
    svc.list.mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ notifications: [], unreadCount: 0, hasMore: false });
    render(<NotificationBell role="driver" />);
    fireEvent.click(screen.getByLabelText("Notifications"));
    fireEvent.click(await screen.findByRole("button", { name: /Retry/ }));
    expect(await screen.findByText("You're all caught up")).toBeTruthy();
  });
});
