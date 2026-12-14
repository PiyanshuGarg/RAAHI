import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "@/lib/config";
import { DOCUMENT_LIMIT, validateUpload, verificationService } from "@/services/verificationService";
afterEach(() => { config.useMock = true; vi.restoreAllMocks(); });
describe("private verification client rules", () => {
  it("allows documents up to 5 MiB and rejects a larger file", () => {
    expect(DOCUMENT_LIMIT).toBe(5 * 1024 * 1024);
    expect(() => validateUpload(new File([new Uint8Array(DOCUMENT_LIMIT)], "licence.pdf", { type: "application/pdf" }))).not.toThrow();
    expect(() => validateUpload(new File([new Uint8Array(DOCUMENT_LIMIT + 1)], "rc.pdf", { type: "application/pdf" }))).toThrow("5 MiB");
  });
  it("allows only PDF JPG PNG selection", () => {
    for (const type of ["application/pdf", "image/jpeg", "image/png"]) expect(() => validateUpload(new File(["test"], "test", { type }))).not.toThrow();
    expect(() => validateUpload(new File(["test"], "test.html", { type: "text/html" }))).toThrow("PDF, JPG or PNG");
  });
  it("never fabricates a demo approval", async () => {
    config.useMock = true; const fetcher = vi.spyOn(globalThis, "fetch");
    await expect(verificationService.mine()).rejects.toThrow("No demo verification"); expect(fetcher).not.toHaveBeenCalled();
  });
});