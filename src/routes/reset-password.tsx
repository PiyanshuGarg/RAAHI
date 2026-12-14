import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { LockKeyhole } from "lucide-react";
import { authService } from "@/services/authService";
import { passwordStrength } from "@/components/auth/AuthForm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const STRENGTH = ["Too short", "Weak", "Fair", "Good", "Strong"];

export const Route = createFileRoute("/reset-password")({
  validateSearch: (s: Record<string, unknown>): { token?: string } => ({
    token: typeof s.token === "string" && s.token ? s.token : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Reset password — RAAHI" },
      { name: "description", content: "Choose a new password for your RAAHI account." },
      { property: "og:title", content: "Reset password — RAAHI" },
      { property: "og:description", content: "Choose a new password for your RAAHI account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const strength = passwordStrength(pw);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 8) return setErr("Password must be at least 8 characters.");
    if (pw !== pw2) return setErr("Passwords don't match.");
    setErr("");
    setBusy(true);
    try {
      const user = await authService.resetPassword(token!, pw);
      toast.success(`Password updated — welcome back, ${user.name.split(" ")[0]}`);
      navigate({ to: "/dashboard" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong.");
    } finally { setBusy(false); }
  };

  return (
    <div className="container-r grid min-h-[80vh] place-items-center pb-24 pt-28">
      <div className="w-full max-w-md">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-accent text-forest"><LockKeyhole className="size-7" /></div>
        <h1 className="mt-6 text-center text-4xl font-normal">Choose a new password.</h1>
        {!token ? (
          <div className="mt-6 text-center">
            <p className="text-muted-foreground">This reset link is missing its token. Request a fresh link from the sign-in page.</p>
            <Button asChild className="mt-6"><Link to="/login">Back to sign in</Link></Button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="mt-8 space-y-4">
            <div>
              <Label htmlFor="npw" className="eyebrow text-muted-foreground">New password</Label>
              <Input id="npw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" className="mt-1.5 h-12 rounded-xl" />
              {pw && (
                <div className="mt-2" aria-live="polite">
                  <div className="flex gap-1">{[1, 2, 3, 4].map((i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= strength ? (strength <= 1 ? "bg-coral" : strength === 2 ? "bg-lime" : "bg-forest") : "bg-border")} />)}</div>
                  <p className="mt-1 text-xs text-muted-foreground">Strength: {STRENGTH[strength]}</p>
                </div>
              )}
            </div>
            <div>
              <Label htmlFor="npw2" className="eyebrow text-muted-foreground">Confirm new password</Label>
              <Input id="npw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" className="mt-1.5 h-12 rounded-xl" />
            </div>
            {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
            <Button type="submit" size="xl" className="w-full" disabled={busy}>{busy ? "Updating…" : "Update password"}</Button>
          </form>
        )}
      </div>
    </div>
  );
}
