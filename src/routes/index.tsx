import { createFileRoute } from "@tanstack/react-router";
import { Hero } from "@/components/home/Hero";
import { FinalCta, FitYourJourney, HowItWorks, OfferSeats, PopularRoutes, SpendSmarter, Trust } from "@/components/home/Sections";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "RAAHI — Har Safar, Saath Saath." },
      { name: "description", content: "Book local rides and intercity carpools across North India, or offer your spare seats. Better journeys, smarter travel." },
      { property: "og:title", content: "RAAHI — Har Safar, Saath Saath." },
      { property: "og:description", content: "Local rides and intercity carpooling with trusted drivers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <>
      <Hero />
      <PopularRoutes />
      <HowItWorks />
      <FitYourJourney />
      <SpendSmarter />
      <OfferSeats />
      <Trust />
      <FinalCta />
    </>
  );
}
