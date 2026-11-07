import { motion, type Variants } from "motion/react";
import type { ReactNode } from "react";

const EASE = [0.16, 1, 0.3, 1] as const;

export function Reveal({ children, delay = 0, y = 24, className, as = "div" }: { children: ReactNode; delay?: number; y?: number; className?: string; as?: "div" | "section" | "li" }) {
  const C = motion[as];
  return (
    <C
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-80px" }}
      transition={{ duration: 0.8, delay, ease: EASE }}
    >
      {children}
    </C>
  );
}

/** Mask-reveal for headings: each line slides up from behind a clip. */
export function MaskLines({ lines, className, delay = 0, animateOnMount = false }: { lines: ReactNode[]; className?: string; delay?: number; animateOnMount?: boolean }) {
  const trigger = animateOnMount ? { animate: "show" } : { whileInView: "show", viewport: { once: true, margin: "-60px" } };
  return (
    <motion.span className={className} initial="hidden" {...trigger} variants={{ show: { transition: { staggerChildren: 0.11, delayChildren: delay } } }}>
      {lines.map((l, i) => (
        <span key={i} className="block overflow-hidden pb-[0.08em]">
          <motion.span className="block" variants={{ hidden: { y: "105%" }, show: { y: "0%", transition: { duration: 0.9, ease: EASE } } }}>
            {l}
          </motion.span>
        </span>
      ))}
    </motion.span>
  );
}

export const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.08 } } };
export const rise: Variants = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE } },
};
