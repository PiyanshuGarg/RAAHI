import type { Socket } from "socket.io-client";
import { config } from "@/lib/config";

/**
 * One shared Socket.IO connection per browser tab, authenticated by the same
 * HttpOnly session cookie as the REST API. Loaded lazily in the browser only.
 */
let socket: Socket | null = null;
let loading: Promise<Socket> | null = null;
let users = 0;

export function socketOrigin(apiBaseUrl = config.apiBaseUrl): string {
  if (!apiBaseUrl) return typeof window === "undefined" ? "" : window.location.origin;
  try { return new URL(apiBaseUrl, typeof window === "undefined" ? "http://localhost" : window.location.href).origin; }
  catch { return ""; }
}

export async function acquireSocket(): Promise<Socket> {
  users += 1;
  if (socket) return socket;
  if (!loading) {
    loading = import("socket.io-client").then(({ io }) => {
      socket = io(socketOrigin(), { withCredentials: true, transports: ["websocket", "polling"], reconnectionDelayMax: 10_000 });
      return socket;
    });
  }
  return loading;
}

export function releaseSocket() {
  users = Math.max(0, users - 1);
  if (users === 0 && socket) { socket.disconnect(); socket = null; loading = null; }
}
