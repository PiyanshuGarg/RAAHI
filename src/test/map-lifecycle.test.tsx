import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapPanel } from "@/components/map/MapPanel";

const maps = vi.hoisted(() => ({ instances: [] as Array<{ remove: ReturnType<typeof vi.fn>; resize: ReturnType<typeof vi.fn>; events: Record<string, () => void> }> }));
vi.mock("@/lib/config", () => ({ config: { mapStyleUrl: "https://example.test/style.json" } }));
vi.mock("maplibre-gl/dist/maplibre-gl-worker.mjs?url", () => ({ default: "worker.js" }));
vi.mock("maplibre-gl", () => ({
  default: undefined,
  setWorkerUrl: vi.fn(),
  Map: class {
    events: Record<string, () => void> = {};
    remove = vi.fn();
    resize = vi.fn();
    constructor() { maps.instances.push(this); }
    on(event: string, handler: () => void) { this.events[event] = handler; }
    once() {}
    isStyleLoaded() { return true; }
    areTilesLoaded() { return true; }
    getCanvas() { return { width: 414, height: 600 }; }
    getStyle() { return { sources: {}, layers: [] }; }
    getSource() { return { setData: vi.fn() }; }
  },
}));

let notifyResize: () => void;
let width = 414;
let height = 600;
beforeEach(() => {
  maps.instances = [];
  width = 414;
  height = 600;
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => height);
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { notifyResize = callback; }
    observe() {}
    disconnect() {}
  });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Map lifecycle", () => {
  it("does not initialize a hidden map until its container has real dimensions", async () => {
    width = 0;
    height = 0;
    render(<MapPanel rides={[]} interactive={false} />);
    await act(async () => { await Promise.resolve(); });
    expect(maps.instances).toHaveLength(0);
    width = 414;
    height = 600;
    act(() => notifyResize());
    await waitFor(() => expect(maps.instances).toHaveLength(1));
  });

  it("resizes the loaded instance and removes it exactly once on unmount", async () => {
    const view = render(<MapPanel rides={[]} interactive={false} />);
    await waitFor(() => expect(maps.instances).toHaveLength(1));
    const instance = maps.instances[0];
    if (!instance) throw new Error("Map was not initialized");
    act(() => instance.events.load?.());
    expect(instance.resize).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(instance.remove).toHaveBeenCalledTimes(1);
  });
});