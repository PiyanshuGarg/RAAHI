import { createFileRoute } from "@tanstack/react-router";
import { FinalCta, HowItWorks, OfferSeats, SpendSmarter } from "@/components/home/Sections";

export const Route = createFileRoute("/how-it-works")({
  head: () => ({
    meta: [
      { title: "How it works — RAAHI" },
      { name: "description", content: "Search, choose and reserve a seat — or publish your own journey — in a few steps." },
      { property: "og:title", content: "How RAAHI works" },
      { property: "og:description", content: "Three steps from here to there." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <div className="pt-[4.5rem]">
      <HowItWorks />
      <SpendSmarter />
      <OfferSeats />
      <FinalCta />
    </div>
  ),
});
