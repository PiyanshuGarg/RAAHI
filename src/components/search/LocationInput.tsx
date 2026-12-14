import { AnimatePresence, motion } from "motion/react";
import { LocateFixed, Loader2, MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { config } from "@/lib/config";
import { LOCATIONS } from "@/data/locations";
import { Button } from "@/components/ui/button";
import { hasMapTiler, maptilerReverse, maptilerSearch } from "@/lib/maptiler";
import type { Location } from "@/types";
import { cn } from "@/lib/utils";

type Item = Location & { real?: boolean };

export function LocationInput({ label, value, onChange, onSelect, allowGeolocate, error, icon, placeholder }: { label: string; value: string; onChange: (v: string) => void; onSelect?: (l: Location) => void; allowGeolocate?: boolean; error?: string; icon?: React.ReactNode; placeholder?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [hi, setHi] = useState(0);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    const ctrl = new AbortController();
    setSearchError(null);
    setItems([]);
    setHi(0);
    setLoading(false);
    // Unconfigured demo mode retains explicitly labelled fixtures; real mode never uses them.
    if (config.useMock && !hasMapTiler()) {
      const q = value.trim().toLowerCase();
      setItems(LOCATIONS.filter((l) => !q || l.name.toLowerCase().includes(q) || l.region.toLowerCase().includes(q)).slice(0, 6));
      return () => { live = false; ctrl.abort(); };
    }
    if (value.trim().length < 2) return () => { live = false; ctrl.abort(); };
    setLoading(true);
    const t = setTimeout(() => {
      maptilerSearch(value, ctrl.signal)
        .then((real) => { if (live) setItems(real.map((r) => ({ ...r, real: true }))); })
        .catch((e) => { if (live && e.name !== "AbortError") setSearchError(e.message ?? "Place search failed"); })
        .finally(() => { if (live) setLoading(false); });
    }, 300);
    return () => { live = false; clearTimeout(t); ctrl.abort(); };
  }, [value]);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const pick = (l: Location) => { onChange(l.name); onSelect?.(l); setOpen(false); };

  const locate = () => {
    if (!("geolocation" in navigator)) { setSearchError("Your browser doesn't support location"); return; }
    setLocating(true);
    setSearchError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const l = await maptilerReverse(pos.coords.longitude, pos.coords.latitude);
          if (l) pick(l); else setSearchError("Couldn't find a place name for your location");
        } catch (e) { setSearchError((e as Error).message); }
        finally { setLocating(false); }
      },
      (err) => { setLocating(false); setSearchError(err.code === 1 ? "Location permission was denied" : "Couldn't get your location"); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const showList = open && (items.length > 0 || loading || !!searchError || value.trim().length >= 2);

  return (
    <div ref={wrap} className="relative">
      <label htmlFor={id} className="eyebrow text-muted-foreground">{label}</label>
      <div className={cn("mt-1.5 flex items-center gap-2.5 rounded-xl border bg-card px-3.5 transition-[border-color,box-shadow] focus-within:border-forest focus-within:ring-4 focus-within:ring-forest/10", error ? "border-destructive" : "border-input")}>
        <span className="text-forest">{icon ?? <MapPin className="size-4" />}</span>
        <input
          id={id}
          value={value}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${id}-list`}
          aria-invalid={!!error}
          onFocus={() => setOpen(true)}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.max(0, Math.min(h + 1, items.length - 1))); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === "Enter" && open && items[hi]) { e.preventDefault(); pick(items[hi]); }
            if (e.key === "Escape") setOpen(false);
          }}
          className="h-12 w-full bg-transparent text-[0.95rem] font-semibold outline-none placeholder:font-medium placeholder:text-muted-foreground/70"
        />
        {allowGeolocate && hasMapTiler() && (
          <Button type="button" variant="ghost" size="icon" onClick={locate} disabled={locating} aria-label="Use my current location" title="Use my current location">
            {locating ? <Loader2 className="size-4 animate-spin" /> : <LocateFixed className="size-4" />}
          </Button>
        )}
      </div>
      <AnimatePresence>{error && <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-1 text-xs font-medium text-destructive">{error}</motion.p>}</AnimatePresence>
      <AnimatePresence>
        {showList && (
          <motion.ul id={`${id}-list`} role="listbox" initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }} transition={{ duration: 0.18 }} className="absolute inset-x-0 top-full z-30 mt-2 max-h-80 origin-top overflow-y-auto rounded-xl border border-border bg-popover p-1 shadow-lift">
            {items.map((l, i) => (
              <li key={l.id} role="option" aria-selected={i === hi}>
                <Button type="button" variant="ghost" onMouseEnter={() => setHi(i)} onClick={() => pick(l)} className={cn("h-auto w-full justify-between gap-3 whitespace-normal px-3 py-2.5 text-left text-sm", i === hi && "bg-secondary")}>
                  <span className="min-w-0 font-semibold">{l.name}</span>
                  <span className="min-w-0 text-xs text-muted-foreground">{l.region}{!l.real && " · demo"}</span>
                </Button>
              </li>
            ))}
            {loading && <li className="flex items-center gap-2 px-3 py-2.5 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />Searching places…</li>}
            {!loading && searchError && <li className="px-3 py-2.5 text-xs font-medium text-destructive">{searchError}</li>}
            {!loading && !searchError && items.length === 0 && <li className="px-3 py-2.5 text-xs text-muted-foreground">No places found</li>}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
