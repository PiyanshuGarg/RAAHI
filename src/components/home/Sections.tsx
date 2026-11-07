import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import { ArrowRight, ArrowUpRight, BadgeCheck, CalendarClock, Coins, Leaf, MapPinned, MessageSquareText, Search, ShieldCheck, SlidersHorizontal, Ticket, Users } from "lucide-react";
import together from "@/assets/together.jpg";
import manali from "@/assets/manali.jpg";
import { Button } from "@/components/ui/button";
import { MaskLines, Reveal, rise, stagger } from "@/components/motion/Reveal";
import { RouteIllustration } from "@/components/brand/RouteIllustration";
import { DemoBadge } from "@/components/common/States";
import { POPULAR_ROUTES } from "@/data/popularRoutes";
import { inr } from "@/lib/format";

function SectionHead({ eyebrow, lines, body, light }: { eyebrow: string; lines: React.ReactNode[]; body?: string; light?: boolean }) {
  return (
    <div className="max-w-2xl">
      <Reveal><p className={`eyebrow ${light ? "text-lime" : "text-coral"}`}>{eyebrow}</p></Reveal>
      <h2 className="mt-4 text-[clamp(2.2rem,4.6vw,3.8rem)] font-normal leading-[1.02]"><MaskLines lines={lines} /></h2>
      {body && <Reveal delay={0.15}><p className={`mt-5 max-w-lg text-lg ${light ? "text-forest-foreground/75" : "text-muted-foreground"}`}>{body}</p></Reveal>}
    </div>
  );
}

export function PopularRoutes() {
  return (
    <section className="container-r py-24 md:py-32">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <SectionHead eyebrow="Popular routes" lines={["Well-travelled roads,", <em key="e" className="italic text-forest">freshly shared.</em>]} />
        <Reveal><DemoBadge>Example journeys · demo prices</DemoBadge></Reveal>
      </div>
      <motion.ul variants={stagger} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {POPULAR_ROUTES.map((r, i) => (
          <motion.li key={r.to + r.from} variants={rise} className={i < 2 ? "lg:col-span-3" : "lg:col-span-2"}>
            <Link to="/explore" search={{ from: r.from, to: r.to }} className="group relative block overflow-hidden rounded-3xl bg-forest-deep">
              <div className={i < 2 ? "aspect-[16/11]" : "aspect-[4/5]"}>
                <img src={r.image} alt={`${r.to} scenery`} loading="lazy" width={1008} height={1200} className="h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-[1.05]" />
              </div>
              <div className="image-scrim absolute inset-0" />
              <div className="absolute inset-x-0 top-0 flex justify-between p-5 text-on-image">
                <span className="eyebrow text-on-image/80">{r.mood}</span>
                <span className="grid size-9 place-items-center rounded-full bg-on-image/15 backdrop-blur-sm transition-colors group-hover:bg-lime group-hover:text-forest-deep"><ArrowUpRight className="size-4" /></span>
              </div>
              <div className="absolute inset-x-0 bottom-0 p-5 text-on-image">
                <p className="font-display text-[1.7rem] leading-tight">{r.from} <span className="text-lime">→</span> {r.to}</p>
                <p className="mt-2 text-sm text-on-image/80">{r.km} km · {r.time} · from {inr(r.from_price)} · {r.rides} rides this week</p>
              </div>
            </Link>
          </motion.li>
        ))}
      </motion.ul>
    </section>
  );
}

export const STEPS = [
  { icon: Search, title: "Search your route", body: "Tell us where and when. We surface local rides and intercity carpools heading your way." },
  { icon: Users, title: "Choose your company", body: "Compare times, prices, vehicles and reviews. Pick the driver and ride that suit you." },
  { icon: Ticket, title: "Reserve & go", body: "Book your seat in seconds, meet at the pickup point, and share the road." },
];

export function HowItWorks() {
  return (
    <section className="bg-card py-24 md:py-32">
      <div className="container-r grid gap-16 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <SectionHead eyebrow="How RAAHI works" lines={["Three steps from", "here to there."]} body="No queues, no surge pricing — just people already heading your way with a spare seat." />
          <Reveal delay={0.2} className="mt-10 hidden max-w-md lg:block"><RouteIllustration delay={0.3} /></Reveal>
        </div>
        <motion.ol variants={stagger} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-80px" }} className="space-y-4">
          {STEPS.map((s, i) => (
            <motion.li key={s.title} variants={rise} className="group grid grid-cols-[auto_1fr] gap-6 rounded-3xl border border-border bg-background p-7 transition-colors hover:border-forest/40">
              <span className="font-display text-5xl leading-none text-forest/25 transition-colors group-hover:text-forest">0{i + 1}</span>
              <div>
                <s.icon className="size-5 text-forest" />
                <h3 className="mt-3 text-2xl">{s.title}</h3>
                <p className="mt-2 text-muted-foreground">{s.body}</p>
              </div>
            </motion.li>
          ))}
        </motion.ol>
      </div>
    </section>
  );
}

export function FitYourJourney() {
  const items = [
    { icon: CalendarClock, t: "Schedule ahead or go now", b: "Intercity carpools days in advance, local rides for today." },
    { icon: SlidersHorizontal, t: "Filters that matter", b: "Luggage, pets, smoke-free, ratings and time of day." },
    { icon: MapPinned, t: "Clear pickup points", b: "Every stop on the route, with times and notes." },
  ];
  return (
    <section className="container-r grid items-center gap-14 py-24 md:py-32 lg:grid-cols-2">
      <Reveal className="relative">
        <div className="overflow-hidden rounded-[2rem]"><motion.img initial={{ scale: 1.1 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }} src={manali} alt="Snowy valley near Manali" loading="lazy" width={1008} height={1200} className="aspect-[5/6] w-full object-cover" /></div>
        <div className="absolute -bottom-6 -right-2 rounded-2xl bg-card p-5 shadow-float sm:-right-8">
          <p className="eyebrow text-muted-foreground">This weekend · demo</p>
          <p className="mt-1 font-display text-4xl">6 rides</p>
          <p className="text-sm text-muted-foreground">Chandigarh → Manali</p>
        </div>
      </Reveal>
      <div>
        <SectionHead eyebrow="Find rides that fit" lines={["Rides shaped", "around your day."]} />
        <ul className="mt-10 space-y-6">
          {items.map((it, i) => (
            <Reveal key={it.t} delay={0.1 * i} as="li" className="flex gap-5">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent text-forest"><it.icon className="size-5" /></span>
              <div><h3 className="font-sans text-lg font-bold tracking-normal">{it.t}</h3><p className="mt-1 text-muted-foreground">{it.b}</p></div>
            </Reveal>
          ))}
        </ul>
        <Reveal delay={0.3}><Button asChild size="lg" className="mt-10"><Link to="/explore">Explore rides <ArrowRight className="transition-transform group-hover/btn:translate-x-1" /></Link></Button></Reveal>
      </div>
    </section>
  );
}

export function SpendSmarter() {
  return (
    <section className="grain overflow-hidden bg-forest py-24 text-forest-foreground md:py-32">
      <div className="container-r grid gap-14 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <SectionHead light eyebrow="Travel together, spend smarter" lines={["Split the road,", <em key="e" className="italic text-lime">not your budget.</em>]} body="When four people share one car, fuel and tolls are shared too. Fewer cars, calmer highways." />
        <Reveal delay={0.15} className="rounded-3xl border border-forest-foreground/15 bg-forest-deep/60 p-7">
          <p className="eyebrow text-forest-foreground/60">Chandigarh → Delhi · illustrative</p>
          {[
            { l: "Private cab", v: 3800, w: "100%" },
            { l: "Express bus (AC)", v: 750, w: "22%" },
            { l: "RAAHI seat", v: 450, w: "13%" },
          ].map((r, i) => (
            <div key={r.l} className="mt-6">
              <div className="flex justify-between text-sm font-semibold"><span>{r.l}</span><span className={i === 2 ? "text-lime" : ""}>{inr(r.v)}</span></div>
              <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-forest-foreground/10">
                <motion.div initial={{ width: 0 }} whileInView={{ width: r.w }} viewport={{ once: true }} transition={{ duration: 1.2, delay: 0.3 + i * 0.15, ease: [0.16, 1, 0.3, 1] }} className={`h-full rounded-full ${i === 2 ? "bg-lime" : "bg-forest-foreground/40"}`} />
              </div>
            </div>
          ))}
          <div className="mt-8 grid grid-cols-2 gap-4 border-t border-forest-foreground/15 pt-6">
            <div><Coins className="size-5 text-lime" /><p className="mt-2 font-display text-3xl">~88%</p><p className="text-xs text-forest-foreground/60">less than a private cab</p></div>
            <div><Leaf className="size-5 text-lime" /><p className="mt-2 font-display text-3xl">3 cars</p><p className="text-xs text-forest-foreground/60">fewer on the road per full ride</p></div>
          </div>
          <p className="mt-5 text-[11px] text-forest-foreground/50">Figures are illustrative estimates, not quotes.</p>
        </Reveal>
      </div>
    </section>
  );
}

export function OfferSeats() {
  return (
    <section className="container-r py-24 md:py-32">
      <div className="grid overflow-hidden rounded-[2rem] bg-card shadow-soft lg:grid-cols-2">
        <div className="relative min-h-[22rem] overflow-hidden">
          <motion.img initial={{ scale: 1.08 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ duration: 1.4 }} src={together} alt="Friends laughing on a road trip" loading="lazy" width={1200} height={1408} className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <div className="p-8 md:p-14">
          <SectionHead eyebrow="For drivers" lines={["A better way to", "offer your spare seats."]} body="Publish your journey in under two minutes. Set your price, pick your passengers, and cover your costs." />
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {["Fare guidance per route", "Approve or auto-accept", "Manage seats live", "Clear earnings summary"].map((t, i) => (
              <Reveal key={t} delay={0.06 * i} as="li" className="flex items-center gap-2.5 text-sm font-semibold"><BadgeCheck className="size-4 text-forest" />{t}</Reveal>
            ))}
          </ul>
          <Reveal delay={0.2} className="mt-10 flex flex-wrap gap-3">
            <Button asChild size="lg"><Link to="/offer-ride">Offer a ride</Link></Button>
            <Button asChild size="lg" variant="outline"><Link to="/driver">Driver workspace</Link></Button>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export const TRUST = [
  { icon: BadgeCheck, t: "Profile checks", b: "Email, phone and ID badges show what a member has confirmed. (Badges here are demo.)" },
  { icon: MessageSquareText, t: "Honest reviews", b: "Every completed ride can be rated by both sides." },
  { icon: ShieldCheck, t: "Transparent pricing", b: "See the seat price and booking fee before you reserve." },
  { icon: MapPinned, t: "Shared trip details", b: "Send your route, driver and vehicle to someone you trust." },
];

export function Trust() {
  return (
    <section className="bg-card py-24 md:py-32">
      <div className="container-r">
        <SectionHead eyebrow="Trust & transparency" lines={["Travel with people", "you can read about."]} />
        <motion.ul variants={stagger} initial="hidden" whileInView="show" viewport={{ once: true }} className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((t) => (
            <motion.li key={t.t} variants={rise} className="rounded-3xl border border-border bg-background p-7">
              <t.icon className="size-6 text-forest" />
              <h3 className="mt-6 text-xl">{t.t}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{t.b}</p>
            </motion.li>
          ))}
        </motion.ul>
        <Reveal className="mt-10"><Link to="/safety" className="inline-flex items-center gap-1.5 font-bold text-forest">Read about safety <ArrowRight className="size-4" /></Link></Reveal>
      </div>
    </section>
  );
}

export function FinalCta() {
  return (
    <section className="container-r py-24 md:py-32">
      <div className="relative overflow-hidden rounded-[2.5rem] bg-lime px-8 py-16 md:px-16 md:py-24">
        <RouteIllustration className="pointer-events-none absolute -right-10 -top-6 hidden w-[34rem] opacity-90 md:block" />
        <div className="relative max-w-2xl text-lime-foreground">
          <h2 className="text-[clamp(2.6rem,6vw,5rem)] font-normal leading-[0.98]"><MaskLines lines={["Someone's already", <em key="e" className="italic">going your way.</em>]} /></h2>
          <Reveal delay={0.2} className="mt-10 flex flex-wrap gap-3">
            <Button asChild size="xl"><Link to="/explore">Find a ride <ArrowRight className="transition-transform group-hover/btn:translate-x-1" /></Link></Button>
            <Button asChild size="xl" variant="outline" className="border-forest/30 bg-transparent hover:bg-forest/5"><Link to="/signup">Create an account</Link></Button>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
