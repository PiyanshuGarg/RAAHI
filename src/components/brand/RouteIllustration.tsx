import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

const PATH = "M30 250 C 110 240, 120 150, 200 150 S 300 60, 390 50";
const STOPS = [
  { x: 30, y: 250, label: "Chandigarh" },
  { x: 200, y: 150, label: "Ambala" },
  { x: 390, y: 50, label: "Delhi" },
];

/** Decorative signature route — storytelling only, not map data. */
export function RouteIllustration({ className, delay = 0.6, light = false }: { className?: string; delay?: number; light?: boolean }) {
  const reduce = useReducedMotion();
  const ink = light ? "stroke-on-image/40" : "stroke-forest/25";
  return (
    <svg viewBox="0 0 420 290" className={cn("overflow-visible", className)} aria-hidden>
      <path d={PATH} fill="none" strokeWidth="1.5" className={cn(ink, "route-dash")} />
      <motion.path
        id="ryvan-route"
        d={PATH}
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        className={light ? "stroke-lime" : "stroke-forest"}
        initial={{ pathLength: reduce ? 1 : 0 }}
        whileInView={{ pathLength: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 1.8, delay, ease: [0.65, 0, 0.35, 1] }}
      />
      {STOPS.map((s, i) => (
        <motion.g
          key={s.label}
          initial={{ opacity: 0, scale: reduce ? 1 : 0.4 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true }}
          transition={{ delay: delay + 0.35 + i * 0.6, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: `${s.x}px ${s.y}px` }}
        >
          {i === STOPS.length - 1 && !reduce && <circle cx={s.x} cy={s.y} r="8" className="fill-coral pulse-ring" />}
          <circle cx={s.x} cy={s.y} r={i === STOPS.length - 1 ? 8 : 6} className={i === STOPS.length - 1 ? "fill-coral" : light ? "fill-on-image" : "fill-forest"} />
          <circle cx={s.x} cy={s.y} r="2.5" className="fill-ivory" />
          <text x={s.x + (i === 0 ? 12 : -12)} y={s.y + (i === 0 ? 4 : -14)} textAnchor={i === 0 ? "start" : "end"} className={cn("text-[11px] font-semibold tracking-wide", light ? "fill-on-image" : "fill-charcoal")}>
            {s.label}
          </text>
        </motion.g>
      ))}
      {!reduce && (
        <g>
          <rect x="-9" y="-6" width="18" height="12" rx="4" className="fill-lime stroke-forest-deep" strokeWidth="1.5">
            <animateMotion dur="7s" begin={`${delay + 2.2}s`} repeatCount="indefinite" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="spline" keySplines="0.45 0 0.55 1">
              <mpath href="#ryvan-route" />
            </animateMotion>
          </rect>
        </g>
      )}
    </svg>
  );
}
