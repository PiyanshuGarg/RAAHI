import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminService } from "@/services/adminService";
import { config } from "@/lib/config";

export const Route = createFileRoute("/admin_/login")({
  head: () => ({
    meta: [
      { title: "Admin sign in — RAAHI Admin" },
      { name: "description", content: "Restricted sign-in for RAAHI administrators." },
      { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Admin sign in — RAAHI Admin" },
      { property: "og:description", content: "Restricted sign-in for RAAHI administrators." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminLogin,
});

function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!email.trim() || !password) { setError("Enter your admin email and password."); return; }
    setBusy(true);
    try {
      await adminService.signIn(email.trim(), password);
      await navigate({ to: "/admin/dashboard", replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-primary p-4">
      <div className="w-full max-w-sm rounded-3xl bg-card p-8 shadow-xl">
        <div className="flex items-center gap-2"><Logo /><span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-forest">Admin</span></div>
        <h1 className="mt-6 flex items-center gap-2 text-2xl font-normal"><ShieldCheck className="size-5 text-primary" />Administrator sign in</h1>
        <p className="mt-1 text-sm text-muted-foreground">Restricted area. Admin accounts are created only by the server setup script — they can't be registered here.</p>
        {config.useMock && <p role="alert" className="mt-4 rounded-xl bg-destructive/10 p-3 text-xs font-semibold text-destructive">The RAAHI server isn't connected, so admin sign-in is unavailable.</p>}
        <form className="mt-6 space-y-4" onSubmit={submit} noValidate>
          <div className="space-y-1.5"><Label htmlFor="admin-email">Email</Label><Input id="admin-email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="admin-password">Password</Label><Input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
          <Button type="submit" className="w-full" size="lg" disabled={busy}><LockKeyhole className="size-4" />{busy ? "Signing in…" : "Sign in"}</Button>
        </form>
      </div>
    </div>
  );
}
