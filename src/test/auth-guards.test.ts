import { beforeEach, describe, expect, it } from "vitest";

import { isAuthenticated, requireAuth, requireRole, userRole } from "@/lib/auth";
import { useDemo } from "@/store/demoStore";

// Rules from the auth requirements: guests must not book or publish, driver
// areas require a driver account, and login must never auto-complete an action.
describe("Demo auth guards", () => {
  beforeEach(() => {
    useDemo.getState().signOut();
  });

  it("treats a guest as unauthenticated", () => {
    expect(isAuthenticated()).toBe(false);
    expect(userRole()).toBeNull();
    expect(requireAuth()).toMatchObject({ ok: false, reason: "unauthenticated" });
  });

  it("lets a signed-in passenger book but not publish", () => {
    useDemo.getState().signIn({ name: "Test Passenger", email: "p@example.com", role: "passenger" });
    expect(requireAuth().ok).toBe(true);
    expect(requireRole("driver")).toMatchObject({ ok: false, reason: "forbidden-role" });
  });

  it("lets a signed-in driver reach the publishing flow", () => {
    useDemo.getState().signIn({ name: "Test Driver", email: "d@example.com", role: "driver" });
    expect(requireRole("driver").ok).toBe(true);
  });

  it("never marks a new driver account as ID-verified", () => {
    useDemo.getState().signIn({ name: "New Driver", email: "n@example.com", role: "driver", verified: { email: false, phone: false, id: false } });
    expect(useDemo.getState().user!.verified.id).toBe(false);
  });

  it("sign-out removes access again", () => {
    useDemo.getState().signIn({ name: "T", email: "t@example.com", role: "passenger" });
    useDemo.getState().signOut();
    expect(requireAuth().ok).toBe(false);
  });
});

import { passwordStrength } from "@/components/auth/AuthForm";
import { authService, AuthPendingError } from "@/services/authService";
describe("auth UI rules", () => {
  it("rates a short password as 0 and a mixed one as strong", () => {
    expect(passwordStrength("abc")).toBe(0);
    expect(passwordStrength("Raahi2026!")).toBe(4);
  });
  it("google sign-in and password reset stay pending in demo mode and never log in", async () => {
    await expect(authService.loginWithGoogleToken("fake-token")).rejects.toBeInstanceOf(AuthPendingError);
    await expect(authService.requestPasswordReset("a@example.test")).rejects.toBeInstanceOf(AuthPendingError);
    expect(authService.getCurrentUser()).toBeNull();
  });
  it("demo sign-in is local, labelled demo, and works in every mode", async () => {
    const user = await authService.signInDemo("passenger");
    expect(user.demo).toBe(true);
    expect(authService.getCurrentUser()?.email).toBe(user.email);
    await authService.signOut();
  });
});
