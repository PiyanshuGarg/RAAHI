import { Minus, Plus, Users } from "lucide-react";

export function PassengerSelector({ value, onChange, max = 6, label = "Passengers" }: { value: number; onChange: (n: number) => void; max?: number; label?: string }) {
  return (
    <div>
      <span className="eyebrow text-muted-foreground">{label}</span>
      <div className="mt-1.5 flex h-12 items-center justify-between rounded-xl border border-input bg-card px-2">
        <Users className="ml-1.5 size-4 text-forest" aria-hidden />
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Fewer passengers" disabled={value <= 1} onClick={() => onChange(value - 1)} className="grid size-8 place-items-center rounded-lg transition-colors hover:bg-secondary disabled:opacity-30"><Minus className="size-4" /></button>
          <output aria-live="polite" className="w-6 text-center font-bold tabular-nums">{value}</output>
          <button type="button" aria-label="More passengers" disabled={value >= max} onClick={() => onChange(value + 1)} className="grid size-8 place-items-center rounded-lg transition-colors hover:bg-secondary disabled:opacity-30"><Plus className="size-4" /></button>
        </div>
      </div>
    </div>
  );
}
