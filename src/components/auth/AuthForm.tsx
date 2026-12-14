import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { motion } from "motion/react";
import { Car, Eye, EyeOff, Info, LockKeyhole, Phone, Sparkles, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import hero from "@/assets/hero.jpg";
import { authService, demoLoginAvailable, type AuthProviders } from "@/services/authService";
import { ApiError } from "@/lib/api";
import { config } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DEMO_USER, DRIVERS } from "@/data/users";
import type { AccountRole, User } from "@/types";
import { cn } from "@/lib/utils";

const loginApi = getRouteApi("/login");
const signupApi = getRouteApi("/signup");
const DEMO_NOTE = "The sign-in server is not connected, so email sign-in is unavailable.";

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

declare global {
  interface Window { google?: { accounts?: { id?: { initialize: (c: object) => void; prompt: () => void } } } }
}

/** Load Google Identity Services once and ask for an ID token. */
function requestGoogleToken(clientId: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const start = () => {
      const gsi = window.google?.accounts?.id;
      if (!gsi) return reject(new Error("Google sign-in could not be loaded. Check your connection."));
      gsi.initialize({
        client_id: clientId,
        callback: (r: { credential?: string }) => (r.credential ? resolve(r.credential) : reject(new Error("Google sign-in was cancelled."))),
      });
      gsi.prompt();
    };
    if (window.google?.accounts?.id) return start();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = start;
    s.onerror = () => reject(new Error("Google sign-in could not be loaded. Check your connection."));
    document.head.appendChild(s);
  });
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const navigate = useNavigate();
  const search = mode === "login" ? loginApi.useSearch() : signupApi.useSearch();
  const redirectTo = search.redirect;
  const [role, setRole] = useState<AccountRole>("passenger");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [terms, setTerms] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? "";
  const strength = passwordStrength(pw);
  const submitting = useRef(false);

  useEffect(() => {
    let live = true;
    authService.getProviders().then((p) => { if (live) setProviders(p); });
    return () => { live = false; };
  }, []);

  const finish = (u: User) => {
    toast.success(u.demo ? `Welcome, ${u.name.split(" ")[0]} — demo session started` : `Welcome, ${u.name.split(" ")[0]}`);
    // Return to the pending page; the user confirms the pending action themselves.
    if (redirectTo) navigate({ to: redirectTo });
    else navigate({ to: u.role === "driver" ? "/driver" : "/dashboard" });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting.current) return; // prevent repeated submissions
    const x: Record<string, string> = {};
    if (mode === "signup" && name.trim().length < 2) x.name = "Enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(email)) x.email = "Enter a valid email address";
    if (pw.length < 8) x.pw = "Password must be at least 8 characters";
    if (mode === "signup" && strength < 2 && !x.pw) x.pw = "Add upper/lowercase letters, numbers or symbols";
    if (mode === "signup" && pw2 !== pw) x.pw2 = "Passwords don't match";
    if (mode === "signup" && phone && !/^\+?[\d ()-]{7,32}$/.test(phone)) x.phone = "Enter a valid phone number";
    if (mode === "signup" && !terms) x.terms = "Please accept the terms to continue";
    setErr(x);
    if (Object.keys(x).length) return;
    submitting.current = true;
    setBusy(true);
    try {
      const u = mode === "login"
        ? await authService.signIn(email, pw)
        : await authService.signUp({ name, email, password: pw, phone: phone || undefined });
      finish(u);
    } catch (e) {
      const fieldErrors = e instanceof ApiError ? (e.body as { errors?: Record<string, string> })?.errors : undefined;
      if (fieldErrors) {
        const mapped: Record<string, string> = {};
        if (fieldErrors.name) mapped.name = fieldErrors.name;
        if (fieldErrors.email) mapped.email = fieldErrors.email;
        if (fieldErrors.password) mapped.pw = fieldErrors.password;
        if (fieldErrors.phone) mapped.phone = fieldErrors.phone;
        setErr(mapped);
      } else {
        setErr({ form: e instanceof Error ? e.message : "Something went wrong" });
      }
    } finally { submitting.current = false; setBusy(false); }
  };

  const demo = async (which: "passenger" | "driver") => {
    setBusy(true);
    try { finish(await authService.signInDemo(which)); }
    catch (e) { setErr({ form: e instanceof Error ? e.message : "Something went wrong" }); }
    finally { setBusy(false); }
  };

  const google = async () => {
    if (providers && !providers.google) {
      toast.info("Google sign-in isn't configured on this server yet.", { description: "Use email and password, or a demo account." });
      return;
    }
    if (!googleClientId) {
      toast.info("Google sign-in isn't configured yet.", { description: "Use email and password, or a demo account." });
      return;
    }
    setBusy(true);
    try {
      const idToken = await requestGoogleToken(googleClientId);
      finish(await authService.loginWithGoogleToken(idToken));
    } catch (e) {
      toast.info(e instanceof Error ? e.message : "Google sign-in failed.", { description: "No account was accessed." });
    } finally { setBusy(false); }
  };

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
          {config.useMock && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-coral/10 px-3 py-2 text-xs text-coral-foreground"><Info className="mt-px size-3.5 shrink-0" />{DEMO_NOTE}</p>
          )}
          {search.message && (
            <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-accent/70 px-3 py-2.5 text-sm font-semibold text-forest">
              <LockKeyhole className="size-4 shrink-0" />{search.message}
            </p>
          )}

          <div className="mt-6 grid gap-3">
            <Button type="button" variant="outline" size="lg" className="h-12 w-full rounded-xl bg-card shadow-sm" onClick={google} disabled={busy}>
              <GoogleMark />Continue with Google{(!googleClientId || !providers?.google) && <span className="ml-1 text-xs font-normal text-muted-foreground">(not configured)</span>}
            </Button>
            <Button type="button" variant="outline" size="lg" className="h-12 w-full rounded-xl bg-card shadow-sm" onClick={() => setPhoneOpen(true)} disabled={busy}>
              <Phone className="text-forest" />Continue with phone number{!providers?.phone && <span className="ml-1 text-xs font-normal text-muted-foreground">(not configured)</span>}
            </Button>
          </div>

          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or continue with email<span className="h-px flex-1 bg-border" /></div>

          {mode === "signup" && config.useMock && (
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
            {mode === "signup" && <F id="phone" label="Phone (optional)" error={err.phone}><Input id="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" aria-invalid={!!err.phone} className="h-12 rounded-xl" /></F>}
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
            {mode === "signup" && (
              <div>
                <label htmlFor="terms" className="flex items-start gap-2.5 text-sm text-muted-foreground">
                  <Checkbox id="terms" checked={terms} onCheckedChange={(c) => setTerms(c === true)} aria-invalid={!!err.terms} className="mt-0.5" />
                  <span>I agree to RAAHI's <Link to="/safety" className="font-semibold text-forest underline-offset-2 hover:underline">safety guidelines</Link> and terms of use.</span>
                </label>
                {err.terms && <p className="mt-1 text-xs font-medium text-destructive">{err.terms}</p>}
              </div>
            )}
          </div>
          {err.form && <p role="alert" className="mt-4 text-sm text-destructive">{err.form}</p>}
          <Button type="submit" size="xl" className="mt-6 w-full" disabled={busy}>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</Button>

          {demoLoginAvailable && <div className="mt-6 rounded-2xl border border-dashed border-border p-4">
            <p className="flex items-center gap-2 text-xs font-bold text-muted-foreground"><Sparkles className="size-3.5 text-forest" />Try a demo account <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] uppercase tracking-wide text-forest">demo</span></p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => demo("passenger")} disabled={busy}>Passenger demo</Button>
              <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => demo("driver")} disabled={busy}>Driver demo</Button>
            </div>
            <p className="mt-2 text-[11px] leading-snug text-muted-foreground">Demo accounts are local samples for exploring the app — they are not real accounts and never touch the server.</p>
          </div>}

          <p className="mt-6 text-center text-sm text-muted-foreground">
            {mode === "login" ? <>New to RAAHI? <Link to="/signup" search={{ redirect: redirectTo }} className="font-bold text-forest hover:underline">Create an account</Link></> : <>Already have an account? <Link to="/login" search={{ redirect: redirectTo }} className="font-bold text-forest hover:underline">Sign in</Link></>}
          </p>
        </motion.form>
      </div>

      <PhoneDialog open={phoneOpen} onOpenChange={setPhoneOpen} providers={providers} />
      <ForgotDialog open={forgotOpen} onOpenChange={setForgotOpen} />
    </div>
  );
}

function ForgotDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setMessage(null); setEmail(""); } };

  const submit = async () => {
    if (!/^\S+@\S+\.\S+$/.test(email)) { setMessage({ kind: "err", text: "Enter a valid email address." }); return; }
    setBusy(true);
    try {
      const text = await authService.requestPasswordReset(email);
      setMessage({ kind: "ok", text });
    } catch (e) {
      setMessage({ kind: "err", text: e instanceof Error ? e.message : "Something went wrong." });
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Reset your password</DialogTitle>
          <DialogDescription>
            {config.useMock
              ? "Demo mode — no backend is connected, so no reset email can be sent."
              : "Enter your account email and we'll send you a secure reset link."}
          </DialogDescription>
        </DialogHeader>
        {config.useMock ? (
          <Button onClick={() => close(false)}>Got it</Button>
        ) : (
          <div className="space-y-3">
            <Label htmlFor="forgot-email" className="eyebrow text-muted-foreground">Email</Label>
            <Input id="forgot-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" className="h-12 rounded-xl" />
            {message && (
              <p role="status" className={cn("rounded-xl px-3 py-2 text-sm", message.kind === "ok" ? "bg-accent/70 font-semibold text-forest" : "bg-coral/10 text-coral-foreground")}>{message.text}</p>
            )}
            <Button className="w-full" onClick={submit} disabled={busy}>{busy ? "Sending…" : "Send reset link"}</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function PhoneDialog({ open, onOpenChange, providers }: { open: boolean; onOpenChange: (o: boolean) => void; providers: AuthProviders | null }) {
  const [phone, setPhone] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [error, setError] = useState("");
  const valid = /^[6-9]\d{9}$/.test(phone);
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setStep("phone"); setError(""); } };
  const unavailable = !config.useMock && providers !== null && !providers.phone;
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{step === "phone" ? "Continue with phone" : "Enter verification code"}</DialogTitle>
          <DialogDescription>
            {config.useMock
              ? "Phone sign-in will be available after backend/auth integration. No SMS is sent and no code is verified in this preview."
              : unavailable
                ? "Phone sign-in isn't configured on this server yet — no SMS provider is set up. Please use email and password."
                : "We'll text you a one-time code to sign in."}
          </DialogDescription>
        </DialogHeader>
        {unavailable ? (
          <Button onClick={() => close(false)}>Got it</Button>
        ) : step === "phone" ? (
          <div className="space-y-3">
            <Label htmlFor="phone" className="eyebrow text-muted-foreground">Mobile number</Label>
            <div className="flex h-12 items-center rounded-xl border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
              <span className="border-r border-border px-3 text-sm font-bold">+91</span>
              <input id="phone" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="98765 43210" className="h-full flex-1 bg-transparent px-3 outline-none" />
            </div>
            <Button className="w-full" disabled={!valid} onClick={() => setStep("otp")}>{config.useMock ? "Preview code screen" : "Send code"}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{config.useMock ? `Preview for +91 ${phone}. Real OTP delivery isn't connected.` : `Code sent to +91 ${phone}.`}</p>
            <div className="flex justify-between gap-2" aria-hidden>{Array.from({ length: 6 }).map((_, i) => <span key={i} className="flex h-12 flex-1 items-center justify-center rounded-xl border border-dashed border-border bg-muted text-muted-foreground">·</span>)}</div>
            {error && <p role="alert" className="text-sm text-coral-foreground">{error}</p>}
            <Button className="w-full" onClick={() => setError("Phone verification isn't configured on this server yet.")}>Verify</Button>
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
