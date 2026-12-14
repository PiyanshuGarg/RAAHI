import { describe, it, expect, vi, afterEach } from "vitest";
import { canTrack, locationFresh, trackingEligible } from "@/services/trackingService";
afterEach(() => { vi.resetModules(); vi.doUnmock("@/lib/config"); vi.unstubAllGlobals(); });
describe("trip safety rules", () => {
  it("only in-progress trips can track", () => { expect(canTrack("in_progress")).toBe(true); for (const status of ["confirmed","pending","rejected","cancelled","completed"]) expect(canTrack(status)).toBe(false); });
  it("only confirmed bookings and completed history have trip links", () => { expect(trackingEligible("confirmed")).toBe(true); expect(trackingEligible("completed")).toBe(true); expect(trackingEligible("pending")).toBe(false); expect(trackingEligible("cancelled")).toBe(false); });
  it("locations stop displaying at two minutes", () => { const p={latitude:30,longitude:76,accuracy:5,heading:null,timestamp:new Date(100000).toISOString()}; expect(locationFresh(p,219999)).toBe(true); expect(locationFresh(p,220000)).toBe(false); expect(locationFresh(null,220000)).toBe(false); });
  it("demo never sends start, tracking or SOS calls", async () => { vi.doMock("@/lib/config",()=>({config:{useMock:true,apiBaseUrl:"/api"}})); const fetch=vi.fn(); vi.stubGlobal("fetch",fetch); const {trackingService}=await import("@/services/trackingService"); expect(()=>trackingService.get("booking")).toThrow(/RAAHI server/); expect(()=>trackingService.start("booking")).toThrow(/RAAHI server/); expect(()=>trackingService.sos("booking","request-123")).toThrow(/RAAHI server/); expect(fetch).not.toHaveBeenCalled(); });
});
