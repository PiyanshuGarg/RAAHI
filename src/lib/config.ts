/** Browser-safe config. Only VITE_* values — never secrets. */
const maptilerKey = ((import.meta.env.VITE_MAPTILER_API_KEY as string | undefined) ?? "").trim();

export const config = {
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "",
  /** Public MapTiler key (restrict by domain in MapTiler dashboard). Empty = maps show a setup message. */
  maptilerKey,
  mapStyleUrl:
    (import.meta.env.VITE_MAP_STYLE_URL as string | undefined) ||
    (maptilerKey ? `https://api.maptiler.com/maps/streets-v2/style.json?key=${maptilerKey}` : ""),
  /** Road routing for smart matching. OpenRouteService key, or a self-hosted OSRM base URL. */
  orsApiKey: ((import.meta.env.VITE_ORS_API_KEY as string | undefined) ?? "").trim(),
  osrmBaseUrl: ((import.meta.env.VITE_OSRM_BASE_URL as string | undefined) ?? "").trim(),
  /** Mock mode is on unless VITE_USE_MOCK is "false" AND an API URL is set. */
  useMock: import.meta.env.VITE_USE_MOCK !== "false" || !import.meta.env.VITE_API_BASE_URL,
};
