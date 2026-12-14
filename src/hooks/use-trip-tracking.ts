import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { acquireSocket, releaseSocket } from "@/lib/realtime";
import type { GPSLocation } from "@/services/trackingService";
import { canTrack } from "@/services/trackingService";
interface Reply { ok: boolean; error?: string; status?: number; snapshot?: { location: GPSLocation | null } }
export function useTripTracking(bookingId: string, status: string, driver: boolean, onStopped: () => void) {
  const [location, setLocation] = useState<GPSLocation | null>(null);
  const [connection, setConnection] = useState("connecting");
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const stopped = useRef(onStopped); stopped.current = onStopped;
  const active = canTrack(status);
  useEffect(() => {
    if (!active) { setLocation(null); setSharing(false); return; }
    let alive = true; let s: Socket | null = null;
    const onConnect = () => {
      setConnection("online");
      s?.emit("trip:subscribe", { bookingId }, (r: Reply) => { if (!alive) return; if (r.ok) { setLocation(r.snapshot?.location ?? null); setError(null); } else { setError(r.error || "Tracking unavailable"); setSharing(false); } });
    };
    const onDisconnect = () => setConnection("offline");
    const onLocation = (p: { bookingId: string; location: GPSLocation }) => { if (p.bookingId === bookingId) setLocation(p.location); };
    const onStop = (p: { bookingId: string }) => { if (p.bookingId === bookingId) { setSharing(false); setLocation(null); stopped.current(); } };
    void acquireSocket().then((sock) => {
      if (!alive) { releaseSocket(); return; }
      s = sock; setSocket(sock);
      sock.on("connect", onConnect); sock.on("disconnect", onDisconnect); sock.on("connect_error", onDisconnect);
      sock.on("trip:location", onLocation); sock.on("trip:stopped", onStop);
      if (sock.connected) onConnect();
    }).catch(() => { if (alive) setConnection("offline"); });
    return () => {
      alive = false; setSocket(null);
      if (s) { s.emit("trip:unsubscribe"); s.off("connect", onConnect); s.off("disconnect", onDisconnect); s.off("connect_error", onDisconnect); s.off("trip:location", onLocation); s.off("trip:stopped", onStop); releaseSocket(); }
    };
  }, [active, bookingId]);
  useEffect(() => {
    if (!sharing || !active || !driver || !socket) return;
    if (!navigator.geolocation) { setError("GPS is unavailable on this device."); setSharing(false); return; }
    let last = 0; let pending = false; let alive = true;
    const watch = navigator.geolocation.watchPosition((p) => {
      if (!socket.connected || pending || Date.now() - last < 5000) return;
      last = Date.now(); pending = true;
      socket.timeout(10000).emit("trip:location", { bookingId, latitude: p.coords.latitude, longitude: p.coords.longitude, accuracy: p.coords.accuracy, heading: p.coords.heading, timestamp: p.timestamp }, (timeout: Error | null, r?: Reply) => {
        pending = false; if (!alive) return;
        if (timeout) setError("Connection interrupted. Waiting to reconnect.");
        else if (!r?.ok) { setError(r?.error || "Location could not be shared."); if (r?.status === 403 || r?.status === 409) setSharing(false); }
        else setError(null);
      });
    }, (e) => { setError(e.code === 1 ? "Location permission denied. Allow location in your browser to share GPS." : "GPS is unavailable. Try again when your device has a location signal."); setSharing(false); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    return () => { alive = false; navigator.geolocation.clearWatch(watch); };
  }, [sharing, active, driver, socket, bookingId]);
  return { location, connection, error, sharing, setSharing };
}
