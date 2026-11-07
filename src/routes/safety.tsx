import { createFileRoute } from "@tanstack/react-router";
import { FinalCta, Trust } from "@/components/home/Sections";
import { Reveal } from "@/components/motion/Reveal";

const TIPS = [
  "Check the driver's reviews, vehicle and plate before you get in.",
  "Meet at the listed public pickup point.",
  "Share your trip details with a friend or family member.",
  "Keep payment and conversation on the platform.",
  "Report anything that feels wrong — your report is taken seriously.",
];

export const Route = createFileRoute("/safety")({
  head: () => ({
    meta: [
      { title: "Safety — RAAHI" },
      { name: "description", content: "How RAAHI approaches trust, transparency and safer shared journeys." },
      { property: "og:title", content: "Safety on RAAHI" },
      { property: "og:description", content: "Travel with people you can read about." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <div className="pt-[4.5rem]">
      <section className="container-r py-20">
        <p className="eyebrow text-coral">Safety</p>
        <h1 className="mt-3 max-w-3xl text-[clamp(2.6rem,6vw,5rem)] font-normal leading-none">Good journeys start with <em className="text-forest">trust.</em></h1>
        <ol className="mt-12 grid gap-4 md:grid-cols-2">
          {TIPS.map((t, i) => (
            <Reveal key={t} delay={i * 0.06} as="li" className="hairline-card flex gap-5 p-6"><span className="font-display text-3xl text-forest/40">0{i + 1}</span><p className="pt-1">{t}</p></Reveal>
          ))}
        </ol>
      </section>
      <Trust />
      <FinalCta />
    </div>
  ),
});
