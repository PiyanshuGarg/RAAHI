import "@testing-library/jest-dom/vitest";
import { config } from "@/lib/config";

// Existing demo regression suites explicitly test the mock adapter, regardless
// of the application's real-mode default. Real tests override this locally.
config.useMock = true;

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
