import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError } from "@/lib/api";

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("api client", () => {
  it("rejects with a clear error when the server never responds, so loading can reset", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((_u, init) => new Promise((_r, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    const err = await api("/rides", { method: "POST", json: {}, timeoutMs: 50 }).catch((e: ApiError) => e) as ApiError & { body: any };
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toMatch(/didn't respond in time/);
  });

  it("surfaces the backend's message and field errors", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ message: "Please fix the highlighted fields.", errors: { pickupNote: "Describe the pickup point (at least 3 characters)." } }), { status: 400 }));
    const err = await api("/rides", { method: "POST", json: {} }).catch((e: ApiError) => e) as ApiError & { body: any };
    expect(err.status).toBe(400);
    expect(err.message).toBe("Please fix the highlighted fields.");
    expect(err.body.errors.pickupNote).toMatch(/pickup/);
  });
});
