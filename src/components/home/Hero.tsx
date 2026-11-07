import { Link } from "@tanstack/react-router";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowRight, Star } from "lucide-react";
import { useRef } from "react";
import hero from "@/assets/hero.jpg";
import { Button } from "@/components/ui/button";
import { MaskLines } from "@/components/motion/Reveal";
import { RouteIllustration } from "@/components/brand/RouteIllustration";
import { SearchPanel } from "@/components/search/SearchPanel";

const EASE = [0.16, 1, 0.3, 1] as const;

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const imgY = useTransform(scrollYProgress, [0, 1], ["0%", "12%"]);
  const routeY = useTransform(scrollYProgress, [0, 1], [0, -60]);

  return (
    <section ref={ref} className="relative">
      <motion.div
        initial={{ clipPath: "inset(0 0 100% 0 round 0 0 2rem 2rem)" }}
        animate={{ clipPath: "inset(0 0 0% 0 round 0 0 2rem 2rem)" }}
        transition={{ duration: 1.2, ease: EASE }}
        className="relative h-[92svh] min-h-[640px] overflow-hidden rounded-b-[2rem] bg-forest-deep"
      >
        <motion.img src={hero} alt="A forest-green SUV on a mountain road near Manali at golden hour" width={1600} height={1200} style={{ y: imgY }} initial={{ scale: 1.12 }} animate={{ scale: 1 }} transition={{ duration: 1.8, ease: EASE }} className="absolute inset-0 h-[115%] w-full object-cover" />
        <div className="image-scrim absolute inset-0" />

        <motion.div style={{ y: routeY }} className="absolute right-[4%] top-[18%] hidden w-[30rem] max-w-[38vw] lg:block">
          <RouteIllustration light delay={1.1} />
        </motion.div>

        <div className="container-r relative flex h-full flex-col justify-end pb-[13rem] md:pb-40 lg:pb-28">
          <div className="max-w-3xl text-on-image">
            <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5, duration: 0.6 }} className="eyebrow text-lime">Har Safar · Saath Saath</motion.p>
            <h1 className="mt-4 text-[clamp(2.9rem,7.6vw,6.4rem)] font-normal leading-[0.95]">
              <MaskLines animateOnMount delay={0.55} lines={["Your next", <>journey <em className="font-normal italic text-lime">starts</em> here.</>]} />
            </h1>
            <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.05, duration: 0.7, ease: EASE }} className="mt-6 max-w-md text-lg text-on-image/85">
              Find your way, share the journey, and make every kilometre count.
            </motion.p>
            <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2, duration: 0.7, ease: EASE }} className="mt-8 flex flex-wrap gap-3">
              <Button asChild size="xl" variant="lime"><Link to="/explore">Book a ride <ArrowRight className="transition-transform group-hover/btn:translate-x-1" /></Link></Button>
              <Button asChild size="xl" variant="glass"><Link to="/offer-ride">Offer a ride</Link></Button>
            </motion.div>
          </div>
        </div>

        <motion.aside
          initial={{ opacity: 0, y: 30, rotate: -2 }}
          animate={{ opacity: 1, y: 0, rotate: -2 }}
          transition={{ delay: 1.5, duration: 0.9, ease: EASE }}
          className="absolute bottom-28 right-[5%] hidden w-72 rounded-2xl bg-card p-4 shadow-float xl:block"
          aria-label="Sample trip preview"
        >
          <div className="flex items-center justify-between">
            <span className="eyebrow text-muted-foreground">Tomorrow · Demo</span>
            <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-bold text-forest">3 seats</span>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div><p className="font-display text-3xl leading-none">06:30</p><p className="mt-1 text-sm font-semibold">Chandigarh</p></div>
            <ArrowRight className="mb-5 size-4 text-muted-foreground" />
            <div className="text-right"><p className="font-display text-3xl leading-none">11:00</p><p className="mt-1 text-sm font-semibold">New Delhi</p></div>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-dashed border-border pt-3">
            <div className="flex items-center gap-2">
              <img src="https://i.pravatar.cc/80?img=13" alt="" className="size-8 rounded-full" />
              <span className="text-sm font-bold">Arjun</span>
              <span className="flex items-center gap-0.5 text-xs text-muted-foreground"><Star className="size-3 fill-coral text-coral" />4.9</span>
            </div>
            <span className="font-display text-xl">₹450</span>
          </div>
        </motion.aside>
      </motion.div>

      <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.3, duration: 0.9, ease: EASE }} className="container-r relative z-10 -mt-44 md:-mt-32 lg:-mt-16">
        <SearchPanel compact className="mx-auto max-w-6xl" />
      </motion.div>
    </section>
  );
}
