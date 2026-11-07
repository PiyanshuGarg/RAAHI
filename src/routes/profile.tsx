import { createFileRoute, Link } from "@tanstack/react-router";
import { BadgeCheck, Car, MapPin, Star } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/store/demoStore";
import { RequireAuth } from "@/components/auth/RequireAuth";
import { AUTH_MESSAGES } from "@/lib/auth";
import { profileService } from "@/services/profileService";
import { useLogout } from "@/hooks/use-logout";
import { UserAvatar } from "@/components/auth/UserAvatar";
import { DRIVERS } from "@/data/users";
import { Skeleton, DemoBadge } from "@/components/common/States";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Profile — RAAHI" },
      { name: "description", content: "Your RAAHI profile, preferences, saved places and privacy settings." },
      { property: "og:title", content: "Profile — RAAHI" },
      { property: "og:description", content: "Manage your RAAHI profile." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RequireAuth message={AUTH_MESSAGES.profile}>
      <Profile />
    </RequireAuth>
  ),
});

function Profile() {
  const ready = useDemo((s) => s.ready);
  const user = useDemo((s) => s.user);
  const places = useDemo((s) => s.savedPlaces);
  const privacy = useDemo((s) => s.privacy);
  const setPrivacy = useDemo((s) => s.setPrivacy);
  const reset = useDemo((s) => s.reset);
  const { logout, busy } = useLogout();
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [phone, setPhone] = useState("");
  useEffect(() => { if (user) { setName(user.name); setBio(user.bio ?? ""); setPhone(user.phone ?? ""); } }, [user]);

  if (!ready || !user) return <div className="container-r pb-24 pt-28"><Skeleton className="h-64" /></div>;

  const v = DRIVERS.find((d) => d.email === user.email)?.vehicle ?? useDemo.getState().rides.find((r) => r.publishedByMe)?.driver.vehicle;
  return (
    <div className="pb-28 pt-[4.5rem]">
      <div className="container-r grid gap-8 pt-10 lg:grid-cols-[20rem_1fr]">
        <aside className="hairline-card h-fit p-6 text-center">
          <UserAvatar user={user} className="mx-auto size-28 rounded-3xl text-3xl" />
          <h1 className="mt-4 text-3xl font-normal">{user.name}</h1>
          <p className="text-sm capitalize text-muted-foreground">{user.role} · since {user.memberSince}</p>
          <p className="mt-2 flex items-center justify-center gap-1 text-sm"><Star className="size-4 fill-coral text-coral" />{user.rating}</p>
          <ul className="mt-6 space-y-2 text-left text-sm">
            {(["email", "phone", "id"] as const).map((k) => (
              <li key={k} className="flex items-center justify-between rounded-xl bg-secondary px-3 py-2"><span className="font-semibold capitalize">{k === "id" ? "Government ID" : k}</span>{user.verified[k] ? <span className="flex items-center gap-1 text-forest"><BadgeCheck className="size-4" />Added</span> : <span className="text-muted-foreground">Not added</span>}</li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-muted-foreground">Demo badges — no real identity verification has taken place.</p>
          <Button variant="outline" className="mt-6 w-full" onClick={() => void logout()} disabled={busy}>Logout</Button>
        </aside>

        <div className="space-y-6">
          <section className="hairline-card p-6 md:p-8">
            <h2 className="text-2xl">Your details</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><Label htmlFor="pn">Name</Label><Input id="pn" value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 rounded-xl" /></div>
              <div><Label htmlFor="pe">Email</Label><Input id="pe" value={user.email} readOnly className="mt-1.5 rounded-xl" /></div>
              <div><Label htmlFor="pp">Phone</Label><Input id="pp" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1.5 rounded-xl" /></div>
              <div className="sm:col-span-2"><Label htmlFor="pb">Bio</Label><Textarea id="pb" value={bio} onChange={(e) => setBio(e.target.value)} className="mt-1.5 rounded-xl" /></div>
            </div>
            <Button className="mt-5" onClick={async () => { if (name.trim().length < 2) return toast.error("Name is too short"); await profileService.update({ name: name.trim(), bio, phone }); toast.success("Profile saved (demo)"); }}>Save changes</Button>
          </section>

          <div className="grid gap-6 md:grid-cols-2">
            <section className="hairline-card p-6">
              <h2 className="text-xl">Saved places</h2>
              <ul className="mt-4 space-y-2 text-sm">{places.map((p) => <li key={p.id} className="flex items-center gap-2"><MapPin className="size-4 text-forest" /><b>{p.label}</b> · {p.location.name}</li>)}</ul>
              <Link to="/dashboard" className="mt-4 inline-block text-sm font-bold text-forest">Manage →</Link>
            </section>
            <section className="hairline-card p-6">
              <h2 className="text-xl">Privacy</h2>
              <div className="mt-4 space-y-3 text-sm">
                {([["showPhone", "Show phone to confirmed drivers"], ["showLastName", "Show full last name"], ["shareTrips", "Allow trip sharing links"]] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center justify-between gap-3">{l}<Switch checked={privacy[k]} onCheckedChange={(c) => setPrivacy({ [k]: c })} /></label>
                ))}
              </div>
            </section>
          </div>

          {user.role === "driver" && v && (
            <section className="hairline-card flex items-center gap-4 p-6"><Car className="size-8 text-forest" /><div><h2 className="text-xl">{v.make} {v.model}</h2><p className="text-sm text-muted-foreground">{v.color} · {v.plate}</p></div></section>
          )}

          <section className="hairline-card p-6 md:p-8">
            <div className="flex items-center justify-between"><h2 className="text-2xl">Reviews</h2><DemoBadge /></div>
            <ul className="mt-4 grid gap-3 md:grid-cols-2">
              {user.reviews.map((r) => <li key={r.id} className="rounded-xl bg-secondary p-4 text-sm"><p className="font-bold">{r.author} · ★ {r.rating}</p><p className="mt-1 text-muted-foreground">"{r.text}"</p></li>)}
            </ul>
          </section>

          <button className="text-xs text-muted-foreground underline" onClick={() => { reset(); toast("Demo data reset"); }}>Reset all demo data</button>
        </div>
      </div>
    </div>
  );
}
