"use client";

import { useState } from "react";
import OnyxStudioButton from "@/components/onyx-studio-button";
import { browserSupabase } from "@/lib/supabase";

type Service = { name: string; description: string };
type Project = { id: string; name: string };

const GOALS = [
  { value: "bookings", label: "Bookings" },
  { value: "calls", label: "Phone calls" },
  { value: "sales", label: "Sales" },
  { value: "leads", label: "Leads" },
];
const LOOKS = ["clean", "bold", "editorial", "warm"];
const TONES = ["warm", "premium", "direct", "playful", "editorial"];
const EMPTY_SERVICE: Service = { name: "", description: "" };

async function call(path: string, init?: RequestInit) {
  const session = await browserSupabase()?.auth.getSession();
  const token = session?.data.session?.access_token;
  const response = await fetch(`/api/studio/${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.detail === "string" ? body.detail : "Something went wrong. Try again.");
  return body;
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That file could not be read."));
    reader.readAsDataURL(file);
  });
}

export default function StudioPage() {
  const [form, setForm] = useState({
    business_name: "", what_it_does: "", goal: "bookings", look: "clean", tone: "direct",
    location: "", legal_name: "", cta_label: "", phone: "", email: "",
    existing_site_url: "", primary: "#1d4ed8", accent: "#f59e0b",
  });
  const [services, setServices] = useState<Service[]>([{ ...EMPTY_SERVICE }]);
  const [project, setProject] = useState<Project | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [built, setBuilt] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [key]: event.target.value });

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await task();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  function saveIntake() {
    return run("Saving", async () => {
      const body = {
        business_name: form.business_name, what_it_does: form.what_it_does, goal: form.goal,
        look: form.look, tone: form.tone, location: form.location, legal_name: form.legal_name,
        cta_label: form.cta_label, phone: form.phone || undefined, email: form.email || undefined,
        existing_site_url: form.existing_site_url || undefined,
        services: services.filter((s) => s.name.trim() || s.description.trim()),
        colors: { primary: form.primary, accent: form.accent },
      };
      setProject(await call("projects", { method: "POST", body: JSON.stringify(body) }));
    });
  }

  function uploadLogo(file: File | undefined) {
    if (!project || !file) return;
    return run("Uploading logo", async () => {
      const result = await call(`projects/${project.id}/logo`, { method: "POST", body: JSON.stringify({ data_url: await readFile(file) }) });
      setLogoUrl(result.logo_url);
    });
  }

  function generateLogo() {
    if (!project) return;
    return run("Creating logo", async () => {
      const result = await call(`projects/${project.id}/logo/generate`, { method: "POST" });
      setLogoUrl(result.logo_url);
    });
  }

  function buildSite() {
    if (!project) return;
    return run("Building your site", async () => {
      const result = await call(`projects/${project.id}/build`, { method: "POST" });
      setBuilt(result.pages);
    });
  }

  const input = "w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm";
  const label = "block text-sm font-medium text-neutral-800 mb-1";

  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      <header className="space-y-4">
        <OnyxStudioButton />
        <h1 className="text-2xl font-semibold text-neutral-900">Build your website</h1>
        <p className="text-sm text-neutral-600">
          Answer these questions once. Onyx writes every page, so you won&apos;t need to prompt it page by page.
        </p>
      </header>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">1. Your business</h2>
        <div><label className={label}>Business name</label><input className={input} value={form.business_name} onChange={set("business_name")} /></div>
        <div><label className={label}>Legal business name</label><input className={input} value={form.legal_name} onChange={set("legal_name")} /></div>
        <div><label className={label}>What do you do? (a few sentences)</label><textarea className={input} rows={3} value={form.what_it_does} onChange={set("what_it_does")} /></div>
        <div><label className={label}>Where you serve customers</label><input className={input} value={form.location} onChange={set("location")} /></div>
        <div className="grid grid-cols-2 gap-4">
          <div><label className={label}>Phone</label><input className={input} value={form.phone} onChange={set("phone")} /></div>
          <div><label className={label}>Email</label><input className={input} value={form.email} onChange={set("email")} /></div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">2. Services</h2>
        {services.map((service, index) => (
          <div key={index} className="space-y-2 rounded-lg border border-neutral-200 p-3">
            <input className={input} placeholder="Service name" value={service.name}
              onChange={(e) => setServices(services.map((s, i) => (i === index ? { ...s, name: e.target.value } : s)))} />
            <input className={input} placeholder="What it includes" value={service.description}
              onChange={(e) => setServices(services.map((s, i) => (i === index ? { ...s, description: e.target.value } : s)))} />
          </div>
        ))}
        {services.length < 8 && (
          <button type="button" className="text-sm font-medium text-blue-700" onClick={() => setServices([...services, { ...EMPTY_SERVICE }])}>
            + Add a service
          </button>
        )}
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">3. Goal and look</h2>
        <div className="grid grid-cols-2 gap-4">
          <div><label className={label}>Main goal</label>
            <select className={input} value={form.goal} onChange={set("goal")}>
              {GOALS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
            </select></div>
          <div><label className={label}>Button text</label><input className={input} placeholder="Book a chair" value={form.cta_label} onChange={set("cta_label")} /></div>
          <div><label className={label}>Look</label>
            <select className={input} value={form.look} onChange={set("look")}>
              {LOOKS.map((l) => <option key={l}>{l}</option>)}
            </select></div>
          <div><label className={label}>Tone</label>
            <select className={input} value={form.tone} onChange={set("tone")}>
              {TONES.map((t) => <option key={t}>{t}</option>)}
            </select></div>
          <div><label className={label}>Main color</label><input type="color" value={form.primary} onChange={set("primary")} /></div>
          <div><label className={label}>Accent color</label><input type="color" value={form.accent} onChange={set("accent")} /></div>
        </div>
        <div><label className={label}>Current website (optional, we will pull the facts from it)</label>
          <input className={input} placeholder="https://" value={form.existing_site_url} onChange={set("existing_site_url")} /></div>
      </section>

      {!project ? (
        <button type="button" disabled={!!busy} onClick={saveIntake}
          className="rounded-lg bg-neutral-900 px-5 py-3 text-sm font-medium text-white disabled:opacity-50">
          {busy ?? "Save and continue"}
        </button>
      ) : (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">4. Logo</h2>
          {logoUrl ? <img src={logoUrl} alt="Your logo" className="h-12" /> : (
            <div className="flex flex-wrap gap-3">
              <label className="cursor-pointer rounded-lg border px-4 py-2 text-sm">
                Upload my logo
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden"
                  onChange={(e) => uploadLogo(e.target.files?.[0])} />
              </label>
              <button type="button" disabled={!!busy} onClick={generateLogo} className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">
                Create a logo for me
              </button>
            </div>
          )}

          <h2 className="pt-4 text-lg font-semibold">5. Build</h2>
          <button type="button" disabled={!!busy} onClick={buildSite}
            className="rounded-lg bg-neutral-900 px-5 py-3 text-sm font-medium text-white disabled:opacity-50">
            {busy ?? "Build my website"}
          </button>
          {built && (
            <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm">
              <p className="font-medium">Your site is ready with {built.length} pages.</p>
              <ul className="mt-2 list-disc pl-5">{built.map((page) => <li key={page}>{page}</li>)}</ul>
            </div>
          )}
        </section>
      )}

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </main>
  );
}
