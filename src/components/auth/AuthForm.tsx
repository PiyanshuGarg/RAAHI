import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { Car, Eye, EyeOff, Info, LockKeyhole, Phone, Sparkles, UserRound } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import hero from "@/assets/hero.jpg";
import { authService } from "@/services/authService";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DEMO_USER, DRIVERS } from "@/data/users";
import type { AccountRole } from "@/types";
import { cn } from "@/lib/utils";

const loginApi = getRouteApi("/login");
const signupApi = getRouteApi("/signup");
const DEMO_NOTE = "Demo mode — real authentication will be connected later.";

/** 0–4 password strength score. */
export function passwordStrength(pw: string): number {
  if (!pw) return 0;
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) s++;
  return s;
}
const STRENGTH = ["Too short", "Weak", "Fair", "Good", "Strong"];

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const navigate = useNavigate();
  const search = mode === "login" ? loginApi.useSearch() : signupApi.useSearch();
  const redirectTo = search.redirect;
  const [role, setRole] = useState<AccountRole>("passenger");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const strength = passwordStrength(pw);

  const finish = (u: { name: string; role: AccountRole }) => {
    toast.success(`Welcome, ${u.name.split(" ")[0]} — demo session started`);
    // Return to the pending page; the user confirms the pending action themselves.
    if (redirectTo) navigate({ to: redirectTo });
    else navigate({ to: u.role === "driver" ? "/driver" : "/dashboard" });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (mode === "signup" && name.trim().length < 2) x.name = "Enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(email)) x.email = "Enter a valid email address";
    if (pw.length < 8) x.pw = "Password must be at least 8 characters";
    if (mode === "signup" && strength < 2 && !x.pw) x.pw = "Add upper/lowercase letters, numbers or symbols";
    if (mode === "signup" && pw2 !== pw) x.pw2 = "Passwords don't match";
    setErr(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    try {
      const u = mode === "login" ? await authService.signIn(email, pw) : await authService.signUp({ name, email, password: pw, role });
      finish(u);
    } catch (e) {
      setErr({ form: e instanceof Error ? e.message : "Something went wrong" });
    } finally { setBusy(false); }
  };

  const demo = async (which: "passenger" | "driver") => {
    setBusy(true);
    try { finish(await authService.signIn(which === "driver" ? DRIVERS[0].email : DEMO_USER.email, "demo")); }
    catch (e) { setErr({ form: e instanceof Error ? e.message : "Something went wrong" }); }
    finally { setBusy(false); }
  };

  const google = () => authService.loginWithGoogle().catch((e: Error) => toast.info(e.message, { description: "No Google window was opened." }));

  return (
    <div className="grid min-h-screen pt-[4.5rem] lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden lg:block">
        <motion.img initial={{ scale: 1.08 }} animate={{ scale: 1 }} transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }} src={hero} alt="Forest-green car on a mountain road at golden hour" className="absolute inset-0 h-full w-full object-cover" />
        <div className="image-scrim absolute inset-0" />
        <div className="absolute bottom-12 left-12 right-12">
          <p className="eyebrow text-on-image/80">RAAHI · fellow traveller</p>
          <p className="mt-3 max-w-md font-display text-5xl leading-tight text-on-image">Har Safar,<br /><em className="text-lime">Saath Saath.</em></p>
        </div>
      </div>
      <div className="flex items-center justify-center px-5 py-12 sm:py-16">
        <motion.form initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} onSubmit={submit} noValidate className="w-full max-w-md">
          <h1 className="text-4xl font-normal sm:text-5xl">{mode === "login" ? "Welcome back." : "Your journey starts here."}</h1>
          <p className="mt-2 text-muted-foreground">{mode === "login" ? "Your next journey is just a step away." : "Create your RAAHI account and travel together."}</p>
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-coral/10 px-3 py-2 text-xs text-coral-foreground"><Info className="mt-px size-3.5 shrink-0" />{DEMO_NOTE} No credentials are checked.</p>
          {search.message && (
            <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-accent/70 px-3 py-2.5 text-sm font-semibold text-forest">
              <LockKeyhole className="size-4 shrink-0" />{search.message}
            </p>
          )}

          <div className="mt-6 grid gap-3">
            <Button type="button" variant="outline" size="lg" className="h-12 w-full rounded-xl bg-card shadow-sm" onClick={google}>
              <GoogleMark />Continue with Google
            </Button>
            <Button type="button" variant="outline" size="lg" className="h-12 w-full rounded-xl bg-card shadow-sm" onClick={() => setPhoneOpen(true)}>
              <Phone className="text-forest" />Continue with phone number
            </Button>
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or continue with email<span className="h-px flex-1 bg-border" /></div>

          {mode === "signup" && (
            <div role="radiogroup" aria-label="Account type" className="mb-4 grid grid-cols-2 gap-3">
              {([["passenger", "Passenger", UserRound], ["driver", "Driver", Car]] as const).map(([v, l, I]) => (
                <button key={v} type="button" role="radio" aria-checked={role === v} onClick={() => setRole(v)} className={cn("flex items-center gap-3 rounded-xl border p-3.5 text-left font-bold transition-colors", role === v ? "border-forest bg-accent" : "border-border bg-card hover:border-foreground/30")}>
                  <I className="size-5 text-forest" />{l}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-4">
            {mode === "signup" && <F id="name" label="Full name" error={err.name}><Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={!!err.name} className="h-12 rounded-xl" /></F>}
            <F id="email" label="Email" error={err.email}><Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" aria-invalid={!!err.email} className="h-12 rounded-xl" /></F>
            <F id="pw" label="Password" error={err.pw} extra={mode === "login" ? <button type="button" onClick={() => setForgotOpen(true)} className="text-xs font-bold text-forest hover:underline">Forgot password?</button> : null}>
              <div className="relative">
                <Input id="pw" type={show ? "text" : "password"} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} aria-invalid={!!err.pw} className="h-12 rounded-xl pr-11" />
                <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted-foreground hover:text-foreground">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
              </div>
              {mode === "signup" && pw && (
                <div className="mt-2" aria-live="polite">
                  <div className="flex gap-1">{[1, 2, 3, 4].map((i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors", i <= strength ? (strength <= 1 ? "bg-coral" : strength === 2 ? "bg-lime" : "bg-forest") : "bg-border")} />)}</div>
                  <p className="mt-1 text-xs text-muted-foreground">Strength: {STRENGTH[strength]}</p>
                </div>
              )}
            </F>
            {mode === "signup" && <F id="pw2" label="Confirm password" error={err.pw2}><Input id="pw2" type={show ? "text" : "password"} value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" aria-invalid={!!err.pw2} className="h-12 rounded-xl" /></F>}
          </div>
          {err.form && <p role="alert" className="mt-4 text-sm text-destructive">{err.form}</p>}
          <Button type="submit" size="xl" className="mt-6 w-full" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</Button>
          {mode === "signup" && <p className="mt-3 text-center text-xs text-muted-foreground">By continuing you agree to RAAHI's <Link to="/safety" className="font-semibold text-forest underline-offset-2 hover:underline">safety guidelines</Link>. Terms and Privacy pages are coming soon.</p>}

          <div className="mt-6 rounded-2xl border border-dashed border-border p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground"><Sparkles className="size-3.5 text-forest" />Try a demo account</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => demo("passenger")}>Passenger demo</Button>
              <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => demo("driver")}>Driver demo</Button>
            </div>
          </div>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "login" ? <>New to RAAHI? <Link to="/signup" search={{ redirect: redirectTo, message: search.message }} className="font-bold text-forest">Create an account</Link></> : <>Already have an account? <Link to="/login" search={{ redirect: redirectTo, message: search.message }} className="font-bold text-forest">Sign in</Link></>}
          </p>
        </motion.form>
      </div>

      <PhoneDialog open={phoneOpen} onOpenChange={setPhoneOpen} />
      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Password reset isn't connected yet</DialogTitle>
            <DialogDescription>{DEMO_NOTE} No reset email will be sent. In this preview, any password works — just sign in again.</DialogDescription>
          </DialogHeader>
          <Button onClick={() => setForgotOpen(false)}>Got it</Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PhoneDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [error, setError] = useState("");
  const valid = /^[6-9]\d{9}$/.test(phone);
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setStep("phone"); setError(""); } };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{step === "phone" ? "Continue with phone" : "Enter verification code"}</DialogTitle>
          <DialogDescription>Phone sign-in will be available after backend/auth integration. No SMS is sent and no code is verified in this preview.</DialogDescription>
        </DialogHeader>
        {step === "phone" ? (
          <div className="space-y-3">
            <Label htmlFor="phone" className="eyebrow text-muted-foreground">Mobile number</Label>
            <div className="flex h-12 items-center rounded-xl border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
              <span className="border-r border-border px-3 text-sm font-bold">+91</span>
              <input id="phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="98765 43210" className="h-full flex-1 bg-transparent px-3 outline-none" />
            </div>
            <Button className="w-full" disabled={!valid} onClick={() => setStep("otp")}>Preview code screen</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Preview for +91 {phone}. Real OTP delivery isn't connected.</p>
            <div className="flex justify-between gap-2" aria-hidden>{Array.from({ length: 6 }).map((_, i) => <span key={i} className="flex h-12 flex-1 items-center justify-center rounded-xl border border-dashed border-border bg-muted text-muted-foreground">·</span>)}</div>
            {error && <p role="alert" className="text-sm text-coral-foreground">{error}</p>}
            <Button className="w-full" onClick={() => authService.loginWithPhone(phone, "").catch((e: Error) => setError(e.message))}>Verify</Button>
            <Button variant="ghost" className="w-full" onClick={() => setStep("phone")}>Change number</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
      <path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2-1.9 3.2-4.7 3.2-8z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9l3.7-2.8z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}

function F({ id, label, error, extra, children }: { id: string; label: string; error?: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return <div><div className="flex items-center justify-between"><Label htmlFor={id} className="eyebrow text-muted-foreground">{label}</Label>{extra}</div><div className="mt-1.5">{children}</div>{error && <p className="mt-1 text-xs font-medium text-destructive">{error}</p>}</div>;
}
