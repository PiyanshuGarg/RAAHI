import { useDemo } from "@/store/demoStore";

/** True once the browser-only demo state has loaded (always false during SSR). */
export const useDemoReady = () => useDemo((s) => s.ready);
