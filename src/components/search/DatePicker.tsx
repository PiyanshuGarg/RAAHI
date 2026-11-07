import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { isoDate, prettyDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function DatePicker({ value, onChange, label = "Travel date", error }: { value: string; onChange: (v: string) => void; label?: string; error?: string }) {
  const [open, setOpen] = useState(false);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return (
    <div>
      <span className="eyebrow text-muted-foreground">{label}</span>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={cn("mt-1.5 flex h-12 w-full items-center gap-2.5 rounded-xl border bg-card px-3.5 text-left text-[0.95rem] font-semibold outline-none transition-[border-color,box-shadow] focus-visible:border-forest focus-visible:ring-4 focus-visible:ring-forest/10", error ? "border-destructive" : "border-input")}>
            <CalendarDays className="size-4 text-forest" />
            {value ? prettyDate(value) : <span className="font-medium text-muted-foreground/70">Any date</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto rounded-2xl p-2" align="start">
          <Calendar
            mode="single"
            selected={value ? new Date(value + "T00:00:00") : undefined}
            onSelect={(d) => { if (d) { onChange(isoDate(d)); setOpen(false); } }}
            disabled={(d) => d < today}
          />
          {value && <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="w-full rounded-lg py-2 text-xs font-semibold text-muted-foreground hover:bg-secondary">Clear date</button>}
        </PopoverContent>
      </Popover>
      {error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}
