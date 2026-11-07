import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";

export const Route = createFileRoute("/signup")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string; message?: string } => ({
    redirect: typeof s.redirect === "string" && s.redirect.startsWith("/") ? s.redirect : undefined,
    message: typeof s.message === "string" ? s.message : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Create account — RAAHI" },
      { name: "description", content: "Join RAAHI as a passenger or driver." },
      { property: "og:title", content: "Create account — RAAHI" },
      { property: "og:description", content: "Book seats or offer rides with RAAHI." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AuthForm mode="signup" />,
});
