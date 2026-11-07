import { beforeEach, describe, expect, it } from "vitest";
import { useDemo } from "@/store/demoStore";
import { authService } from "@/services/authService";
import { tokenStore } from "@/lib/api";
import { requireAuth } from "@/lib/auth";

describe("Account switching and logout", () => {
  beforeEach(() => { localStorage.clear(); useDemo.getState().reset(); });

  it("clears the session and visible personal state without deleting public rides or saved account data", async () => {
    useDemo.getState().signIn({ name: "Account A", email: "a@example.test", role: "passenger" });
    useDemo.getState().addPlace("A home", "chandigarh");
    const publicIds = useDemo.getState().rides.filter((r) => !r.publishedByMe).map((r) => r.id);
    tokenStore.set("demo-test-token");
    await authService.signOut();
    expect(requireAuth().ok).toBe(false);
    expect(tokenStore.get()).toBeNull();
    expect(useDemo.getState().savedPlaces).toEqual([]);
    expect(useDemo.getState().bookings).toEqual([]);
    // Published rides stay in shared discovery after logout; only personal state clears.
    expect(useDemo.getState().rides.map((r) => r.id)).toEqual([...publicIds, ...useDemo.getState().rides.filter((r) => r.publishedByMe).map((r) => r.id)]);
    expect(useDemo.getState().accounts["a@example.test"].user.name).toBe("Account A");
  });

  it("restores the selected account's name, role and preferences rather than the previous profile", async () => {
    await authService.signUp({ name: "Account A", email: "A@example.test", password: "demo-password", role: "driver" });
    useDemo.getState().updateUser({ bio: "A's biography" });
    useDemo.getState().setPrivacy({ showPhone: true });
    await authService.signOut();
    await authService.signUp({ name: "Account B", email: "b@example.test", password: "demo-password", role: "passenger" });
    expect(useDemo.getState().user).toMatchObject({ name: "Account B", email: "b@example.test", avatar: "", reviews: [] });
    expect(useDemo.getState().user?.bio).toBeUndefined();
    expect(useDemo.getState().privacy.showPhone).toBe(false);
    await authService.signOut();
    await authService.signIn("a@example.test", "demo-password");
    expect(useDemo.getState().user).toMatchObject({ name: "Account A", role: "driver", bio: "A's biography" });
    expect(useDemo.getState().privacy.showPhone).toBe(true);
  });

  it("keeps the existing demo identities and restores a cleared session as signed out after hydration", async () => {
    await authService.signIn("piya@example.com", "demo-password");
    expect(useDemo.getState().user?.name).toBe("Piya Sharma");
    await authService.signOut();
    await useDemo.persist.rehydrate();
    expect(useDemo.getState().user).toBeNull();
    await authService.signIn("simran@example.com", "demo-password");
    expect(useDemo.getState().user).toMatchObject({ name: "Simran Kaur", role: "driver" });
  });
});