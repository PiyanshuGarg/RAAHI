import { createFileRoute } from "@tanstack/react-router";
import { AuthForm } from "@/components/auth/AuthForm";

export const Route = createFileRoute("/login")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string; message?: string } => ({
    redirect: typeof s.redirect === "string" && s.redirect.startsWith("/") ? s.redirect : undefined,
    message: typeof s.message === "string" ? s.message : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Sign in — RAAHI" },
      { name: "description", content: "Sign in to RAAHI to manage your rides and bookings." },
      { property: "og:title", content: "Sign in — RAAHI" },
      { property: "og:description", content: "Access your RAAHI account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => <AuthForm mode="login" />,
});
