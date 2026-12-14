import { useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowUpDown, Circle, MapPin, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { LocationInput } from "./LocationInput";
import { DatePicker } from "./DatePicker";
import { PassengerSelector } from "./PassengerSelector";
import { findLocationByName } from "@/data/locations";
import { normalizeCity, searchErrors } from "@/services/rideService";
import type { Location, RideSearch, RideType } from "@/types";
import { cn } from "@/lib/utils";
import { config } from "@/lib/config";

export function SearchPanel({ initial, compact = false, className }: { initial?: RideSearch; compact?: boolean; className?: string }) {
  const navigate = useNavigate();
  const [from, setFrom] = useState(initial?.from ?? "");
  const [to, setTo] = useState(initial?.to ?? "");
  const [fromPlace, setFromPlace] = useState<Location | undefined>();
  const [toPlace, setToPlace] = useState<Location | undefined>();
  const changeFrom = (value: string) => { setFrom(value); setFromPlace(undefined); };
  const changeTo = (value: string) => { setTo(value); setToPlace(undefined); };
  const [date, setDate] = useState(initial?.date ?? "");
  const [seats, setSeats] = useState(initial?.seats ?? 1);
  const [type, setType] = useState<RideType>(initial?.type ?? "intercity");
  const [errors, setErrors] = useState<{ from?: string; to?: string; date?: string; seats?: string }>({});
  const [spin, setSpin] = useState(0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = searchErrors({ from, to, date, seats });
    const exact = (value: string) => {
      const location = findLocationByName(normalizeCity(value));
      return location && (normalizeCity(location.name) === normalizeCity(value) || location.id === normalizeCity(value)) ? location : undefined;
    };
    const f = fromPlace ?? (config.useMock ? exact(from) : undefined);
    const t = toPlace ?? (config.useMock ? exact(to) : undefined);
    if (!from.trim()) err.from = "Where are you leaving from?";
    else if (!f) err.from = "Pick a city from the suggestions";
    if (!to.trim()) err.to = "Where are you going?";
    else if (!t) err.to = "Pick a city from the suggestions";
    if (f && t && f.id === t.id) err.to = "Destination must differ from origin";
    setErrors(err);
    if (Object.keys(err).length || !f || !t) return;
    navigate({ to: "/explore", search: { from: f.name, to: t.name, date: date || undefined, seats, type, fromLng: f.coords[0], fromLat: f.coords[1], toLng: t.coords[0], toLat: t.coords[1] } });
  };

  const swapBtn = (
    <motion.button type="button" aria-label="Swap origin and destination" animate={{ rotate: spin }} transition={{ type: "spring", stiffness: 260, damping: 20 }} onClick={() => { setFrom(to); setTo(from); setFromPlace(toPlace); setToPlace(fromPlace); setSpin((s) => s + 180); }} className="grid size-9 place-items-center rounded-full border border-border bg-card text-forest shadow-soft transition-colors hover:bg-accent">
      <ArrowUpDown className={cn("size-4", compact && "lg:rotate-90")} />
    </motion.button>
  );

  return (
    <form onSubmit={submit} noValidate className={cn("rounded-3xl border border-border bg-card p-4 shadow-float sm:p-5", className)}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div role="radiogroup" aria-label="Ride type" className="relative inline-flex rounded-xl bg-secondary p-1">
          {(["intercity", "local"] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(t)} className={cn("relative z-10 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors", type === t ? "text-forest-foreground" : "text-muted-foreground hover:text-foreground")}>
              {type === t && <motion.span layoutId={`type-pill-${compact}`} className="absolute inset-0 -z-10 rounded-lg bg-forest" transition={{ type: "spring", bounce: 0.15, duration: 0.45 }} />}
              {t === "intercity" ? "Intercity ride" : "Local ride"}
            </button>
          ))}
        </div>
        {!compact && config.useMock && <span className="hidden text-xs text-muted-foreground sm:block">Demo cities across North India</span>}
      </div>
      {compact ? (
        <div className="grid gap-3 lg:grid-cols-[1fr_auto_1fr_0.8fr_0.7fr_auto] lg:items-end">
           <LocationInput label="Leaving from" value={from} onChange={changeFrom} onSelect={setFromPlace} error={errors.from} placeholder="Chandigarh" allowGeolocate icon={<Circle className="size-3.5 fill-current" />} />
          <div className="flex justify-center lg:pb-1.5">{swapBtn}</div>
           <LocationInput label="Going to" value={to} onChange={changeTo} onSelect={setToPlace} error={errors.to} placeholder="New Delhi" icon={<MapPin className="size-4" />} />
           <DatePicker value={date} onChange={setDate} error={errors.date} />
          <PassengerSelector value={seats} onChange={setSeats} />
          <Button type="submit" size="xl" className="lg:h-12"><Search /> Search rides</Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="relative grid gap-3">
             <LocationInput label="Leaving from" value={from} onChange={changeFrom} onSelect={setFromPlace} error={errors.from} placeholder="Chandigarh" allowGeolocate icon={<Circle className="size-3.5 fill-current" />} />
             <LocationInput label="Going to" value={to} onChange={changeTo} onSelect={setToPlace} error={errors.to} placeholder="New Delhi" icon={<MapPin className="size-4" />} />
            <div className="absolute right-3 top-[3.85rem] z-20">{swapBtn}</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
             <DatePicker value={date} onChange={setDate} error={errors.date} />
            <PassengerSelector value={seats} onChange={setSeats} />
          </div>
          <Button type="submit" size="xl" className="mt-1"><Search /> Search rides</Button>
        </div>
      )}
    </form>
  );
}
