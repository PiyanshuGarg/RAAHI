import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { config } from "@/lib/config";
import { LocationInput } from "@/components/search/LocationInput";
import { mapService } from "@/services/mapService";
import { maptilerSearch } from "@/lib/maptiler";
import { roadRoute, HEIGIT_ORS_DIRECTIONS_URL } from "@/services/routingService";
import { useState } from "react";
import { addMinutes, duration } from "@/lib/format";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); config.useMock = true; config.maptilerKey = ""; config.orsApiKey = ""; });

describe("real location search", () => {
  it("does not call the unimplemented backend maps endpoint", async () => {
    config.useMock = false;
    config.maptilerKey = "test-public-key";
    const legacy = vi.spyOn(mapService, "autocomplete").mockResolvedValue([]);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [] }) }));
    render(<LocationInput label="Origin" value="Chandigarh" onChange={() => {}} />);
    fireEvent.focus(screen.getByRole("combobox"));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(legacy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it.each(["Chandigarh", "Ludhiana", "Delhi", "Manali", "Shimla"])("searches %s through MapTiler with Indian country restriction", async (city) => {
    config.maptilerKey = "test-public-key";
    const coords = [76.7794, 30.7333];
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [{ id: city, text: city, place_name: `${city}, India`, center: coords }] }) });
    vi.stubGlobal("fetch", request);
    const places = await maptilerSearch(city);
    const url = new URL(request.mock.calls[0][0]);
    expect(url.pathname).toBe(`/geocoding/${city}.json`);
    expect(url.searchParams.get("country")).toBe("in");
    expect(places[0].coords).toEqual([76.7794, 30.7333]);
    expect(places[0].region).toBe("India");
  });

  it("distinguishes missing configuration from an empty successful response", async () => {
    await expect(maptilerSearch("Chandigarh")).rejects.toThrow("VITE_MAPTILER_API_KEY");
    config.maptilerKey = "test-public-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [] }) }));
    await expect(maptilerSearch("unknown")).resolves.toEqual([]);
  });

  it("rejects malformed coordinates rather than offering invalid selections", async () => {
    config.maptilerKey = "test-public-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [{ id: "broken", text: "Broken", center: [200, 100] }] }) }));
    await expect(maptilerSearch("broken")).rejects.toThrow("invalid location coordinates");
  });

  it("reports network failure and invalid JSON separately from no matches", async () => {
    config.maptilerKey = "test-public-key";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(maptilerSearch("Chandigarh")).rejects.toThrow("check your connection");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => { throw new SyntaxError(); } }));
    await expect(maptilerSearch("Chandigarh")).rejects.toThrow("invalid response");
  });

  it("debounces rapid edits and never selects arbitrary typed text", async () => {
    config.useMock = false; config.maptilerKey = "test-public-key";
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [] }) });
    const select = vi.fn(); vi.stubGlobal("fetch", request);
    function Field() {
      const [value, setValue] = useState("");
      return <LocationInput label="Origin" value={value} onChange={setValue} onSelect={select} />;
    }
    render(<Field />);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "Chan" } });
    fireEvent.change(input, { target: { value: "Chandigarh" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(request).not.toHaveBeenCalled();
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(String(request.mock.calls[0][0])).toContain("/Chandigarh.json");
    expect(select).not.toHaveBeenCalled();
  });

  it.each([403, 429, 503])("distinguishes provider error %s from no results", async (status) => {
    config.maptilerKey = "test-public-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status }));
    await expect(maptilerSearch("Chandigarh")).rejects.toThrow(status === 403 ? "key rejected" : status === 429 ? "quota" : "unavailable");
  });

  it("keeps selected origin and destination independent", async () => {
    config.useMock = false; config.maptilerKey = "test-public-key";
    const origin = vi.fn(), destination = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => ({ features: [{ id: url.includes("Chandigarh") ? "chd" : "ldh", text: url.includes("Chandigarh") ? "Chandigarh" : "Ludhiana", place_name: "Punjab, India", center: [76, 30] }] }) })));
    function Pair() {
      const [from, setFrom] = useState("Chandigarh"), [to, setTo] = useState("Ludhiana");
      return <><LocationInput label="Origin" value={from} onChange={setFrom} onSelect={origin} /><LocationInput label="Destination" value={to} onChange={setTo} onSelect={destination} /></>;
    }
    render(<Pair />);
    fireEvent.focus(screen.getByLabelText("Origin"));
    fireEvent.click(await screen.findByRole("button", { name: /Chandigarh/ }));
    expect(origin).toHaveBeenCalledWith(expect.objectContaining({ name: "Chandigarh", coords: [76, 30] }));
    expect(destination).not.toHaveBeenCalled();
    fireEvent.focus(screen.getByLabelText("Destination"));
    fireEvent.click(await screen.findByRole("button", { name: /Ludhiana/ }));
    expect(destination).toHaveBeenCalledWith(expect.objectContaining({ name: "Ludhiana" }));
  });
});

describe("provider driving route", () => {
  it("formats fractional provider minutes as hours and whole minutes", () => {
    expect(duration(126.4)).toBe("2h 06m");
    expect(addMinutes("08:00", 126.4)).toEqual({ time: "10:06", dayOffset: 0 });
  });
  it("uses HeiGIT coordinates and converts provider metres/seconds without estimation", async () => {
    config.orsApiKey = "test-routing-key";
    const geometry = [[76.7794, 30.7333], [76.5, 30.8], [75.8573, 30.901]];
    const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [{ geometry: { type: "LineString", coordinates: geometry }, properties: { summary: { distance: 103250, duration: 7560 } } }] }) });
    vi.stubGlobal("fetch", request);
    const route = await roadRoute([[76.7794, 30.7333], [75.8573, 30.901]]);
    expect(request.mock.calls[0][0]).toBe(HEIGIT_ORS_DIRECTIONS_URL);
    expect(JSON.parse(request.mock.calls[0][1].body).coordinates).toEqual([[76.7794, 30.7333], [75.8573, 30.901]]);
    expect(route).toEqual({ geometry, distanceKm: 103.25, durationMin: 126 });
  });

  it("rejects invalid coordinates before making requests", async () => {
    config.orsApiKey = "test-routing-key";
    const request = vi.fn(); vi.stubGlobal("fetch", request);
    await expect(roadRoute([[190, 30], [75, 30]])).rejects.toThrow("valid locations");
    expect(request).not.toHaveBeenCalled();
  });

  it("never substitutes sample geometry on provider failure", async () => {
    config.orsApiKey = "test-routing-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) }));
    await expect(roadRoute([[76.1, 30.1], [75.1, 30.1]])).rejects.toThrow("unavailable");
  });

  it("rejects malformed route metrics", async () => {
    config.orsApiKey = "test-routing-key";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ features: [{ geometry: { type: "LineString", coordinates: [[76, 30], [75, 30]] }, properties: { summary: { distance: null, duration: 300 } } }] }) }));
    await expect(roadRoute([[76.2, 30.2], [75.2, 30.2]])).rejects.toThrow("valid driving route");
  });
});