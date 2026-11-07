import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import { Star } from "lucide-react";
import { inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DEFAULT_FILTERS, TIME_SLOTS, type Filters } from "./filters";

export function FilterPanel({ value, onChange, count }: { value: Filters; onChange: (f: Filters) => void; count: number }) {
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => onChange({ ...value, [k]: v });
  const dirty = JSON.stringify(value) !== JSON.stringify(DEFAULT_FILTERS);

  return (
    <div className="space-y-7">
      <div className="flex items-baseline justify-between">
        <h2 className="text-2xl">Filters</h2>
        <button type="button" disabled={!dirty} onClick={() => onChange(DEFAULT_FILTERS)} className="text-xs font-bold text-forest underline-offset-4 hover:underline disabled:text-muted-foreground disabled:no-underline">Reset all</button>
      </div>

      <Group title="Departure time">
        {TIME_SLOTS.map((t) => (
          <Check key={t.id} label={t.label} checked={value.times.includes(t.id)} onChange={(c) => set("times", c ? [...value.times, t.id] : value.times.filter((x) => x !== t.id))} />
        ))}
      </Group>

      <Group title="Max price per seat" aside={inr(value.maxPrice)}>
        <Slider min={50} max={2000} step={10} value={[value.maxPrice]} onValueChange={([v]) => set("maxPrice", v)} aria-label="Maximum price" />
      </Group>

      <Group title="Seats needed">
        <div className="flex gap-1.5">
          {[1, 2, 3, 4].map((n) => (
            <Seg key={n} active={value.minSeats === n} onClick={() => set("minSeats", n)}>{n}{n === 4 && "+"}</Seg>
          ))}
        </div>
      </Group>

      <Group title="Driver rating">
        <div className="flex gap-1.5">
          {[0, 4.5, 4.8].map((r) => (
            <Seg key={r} active={value.minRating === r} onClick={() => set("minRating", r)}>
              {r === 0 ? "Any" : <><Star className="size-3 fill-coral text-coral" />{r}+</>}
            </Seg>
          ))}
        </div>
      </Group>

      <Group title="Ride type">
        <div className="flex gap-1.5">
          {(["any", "intercity", "local"] as const).map((t) => (
            <Seg key={t} active={value.type === t} onClick={() => set("type", t)}>{t === "any" ? "All" : t}</Seg>
          ))}
        </div>
      </Group>

      <Group title="Preferences">
        <Check label="Luggage space" checked={value.luggage} onChange={(c) => set("luggage", c)} />
        <Check label="Pets allowed" checked={value.pets} onChange={(c) => set("pets", c)} />
        <Check label="Smoke-free" checked={value.smokeFree} onChange={(c) => set("smokeFree", c)} />
      </Group>

      <p className="text-xs text-muted-foreground" aria-live="polite">{count} ride{count === 1 ? "" : "s"} match</p>
    </div>
  );
}

function Group({ title, aside, children }: { title: string; aside?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 flex w-full items-center justify-between text-sm font-bold">{title}{aside && <span className="font-semibold text-forest">{aside}</span>}</legend>
      <div className="space-y-2.5">{children}</div>
    </fieldset>
  );
}
function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (c: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
      <Checkbox checked={checked} onCheckedChange={(c) => onChange(c === true)} className="data-[state=checked]:border-forest data-[state=checked]:bg-forest" />
      {label}
    </label>
  );
}
function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={cn("inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border text-xs font-bold capitalize transition-colors", active ? "border-forest bg-forest text-forest-foreground" : "border-border bg-card hover:border-foreground/30")}>
      {children}
    </button>
  );
}
