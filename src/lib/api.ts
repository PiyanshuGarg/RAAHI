import { config } from "./config";

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

const TOKEN_KEY = "ryvan.token";
export const tokenStore = {
  get: () => (typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY)),
  set: (t: string | null) => {
    if (typeof window === "undefined") return;
    if (t) window.localStorage.setItem(TOKEN_KEY, t);
    else window.localStorage.removeItem(TOKEN_KEY);
  },
};

/** Thin fetch client for the future Express + MongoDB backend. */
/** Requests that never settle (server hung, network blocked) must not leave the UI loading forever. */
export const API_TIMEOUT_MS = 20_000;

export async function api<T>(path: string, init: RequestInit & { json?: unknown; timeoutMs?: number } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.json !== undefined) headers.set("Content-Type", "application/json");
  const token = tokenStore.get();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const { json, timeoutMs = API_TIMEOUT_MS, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  rest.signal?.addEventListener("abort", () => controller.abort());
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${config.apiBaseUrl}${path}`, {
      ...rest,
      headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      credentials: "include",
      signal: controller.signal,
    });
    text = await res.text();
  } catch {
    if (controller.signal.aborted && !rest.signal?.aborted) {
      throw new ApiError(0, "The RAAHI server didn't respond in time. Check that it is running and connected to the database, then try again.");
    }
    throw new ApiError(0, "Can't reach the RAAHI server. Check that it is running and try again.");
  } finally {
    clearTimeout(timer);
  }
  let body: any;
  try { body = text ? JSON.parse(text) : undefined; } catch { body = undefined; }
  if (res.ok && body === undefined && text) throw new ApiError(502, "The server sent an unexpected response.");
  if (!res.ok) throw new ApiError(res.status, body?.message ?? res.statusText, body);
  return body as T;
}

export const delay = (ms = 450) => new Promise((r) => setTimeout(r, ms));
