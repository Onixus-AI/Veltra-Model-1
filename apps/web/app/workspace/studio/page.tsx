"use client";

import { useEffect, useState } from "react";
import OnyxStudioButton from "@/components/onyx-studio-button";
import { browserSupabase } from "@/lib/supabase";

type Service = { name: string; description: string };
type Project = { id: string; name: string };
type Zone = { id: string; name: string };
type CloudflareState = { configured: boolean; connected: boolean; selection?: { id?: string; name?: string } };

// Where a domain points depends on the client's host; Vercel is the common one, so it is the default.
const DEFAULT_TARGET = "cname.vercel-dns.com";

const GOALS = [
  { value: "bookings", label: "Bookings" },
  { value: "calls", label: "Phone calls" },
  { value: "sales", label: "Sales" },
  { value: "leads", label: "Leads" },
];
const LOOKS = ["clean", "bold", "editorial", "warm"];
const TONES = ["warm", "premium", "direct", "playful", "editorial"];
const EMPTY_SERVICE: Service = { name: "", description: "" };

async function callPath(path: string, init?: RequestInit) {
  const session = await browserSupabase()?.auth.getSession();
  const token = session?.data.session?.access_token;
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = typeof body.detail === "string" ? body.detail : typeof body.error === "string" ? body.error : null;
    throw new Error(detail ?? "Something went wrong. Try again.");
  }
  return body;
}

const call = (path: string, init?: RequestInit) => callPath(`/api/studio/${path}`, init);

async function callText(path: string) {
  const session = await browserSupabase()?.auth.getSession();
  const token = session?.data.session?.access_token;
  const response = await fetch(`/api/studio/${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) throw new Error("That page could not be loaded.");
  return response.text();
}
const cf = (path: string, init?: RequestInit) => callPath(`/api/cloudflare${path}`, init);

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
  const [domain, setDomain] = useState<CloudflareState | null>(null);
  const [zones, setZones] = useState<Zone[] | null>(null);
  const [target, setTarget] = useState(DEFAULT_TARGET);
  const [pointed, setPointed] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ page: string; html: string } | null>(null);

  useEffect(() => {
    cf("").then(setDomain).catch(() => setDomain(null));
  }, []);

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

  function openPage(page: string) {
    if (!project) return;
    return run("Opening", async () => {
      // The stylesheet is fetched alongside and put inline, because the preview frame has no
      // session of its own and so cannot load it the way a browser normally would.
      const [html, css] = await Promise.all([
        callText(`projects/${project.id}/site/${page}`),
        callText(`projects/${project.id}/site/styles.css`),
      ]);
      setPreview({ page, html: html.replace(/<link rel="stylesheet"[^>]*>/, `<style>${css}</style>`) });
    });
  }

  function buildSite() {
    if (!project) return;
    return run("Building your site", async () => {
      const result = await call(`projects/${project.id}/build`, { method: "POST" });
      setBuilt(result.pages);
    });
  }

  function connectDomain() {
    return run("Opening Cloudflare", async () => {
      const { url } = await cf("/start", { method: "POST" });
      window.location.href = url;
    });
  }

  function loadZones() {
    return run("Loading your domains", async () => setZones((await cf("/zones")).zones));
  }

  function pickZone(zone: Zone) {
    return run("Choosing domain", async () => {
      const { selection } = await cf("/select", { method: "POST", body: JSON.stringify({ id: zone.id }) });
      setDomain((was) => (was ? { ...was, selection } : was));
    });
  }

  function pointDomain() {
    const zone = domain?.selection?.name;
    if (!zone) return;
    return run("Updating DNS", async () => {
      // The apex and www both point at the host, so the site answers either way.
      const results = [];
      for (const name of [zone, `www.${zone}`]) {
        const body = JSON.stringify({ name, type: "CNAME", content: target.trim() });
        results.push(await cf("/dns", { method: "POST", body }));
      }
      const replaced = results.filter((r) => r.replaced).length;
      setPointed(`${zone} and www.${zone} now point at ${target.trim()}.`
        + (replaced ? ` ${replaced} existing record${replaced > 1 ? "s were" : " was"} updated.` : "")
        + " DNS can take a few minutes to spread.");
    });
  }

  const input = "w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-50";
  const label = "block text-sm font-medium text-neutral-300 mb-1";

  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      <header className="space-y-4">
        <OnyxStudioButton />
        <h1 className="text-2xl font-semibold text-neutral-50">Build your website</h1>
        <p className="text-sm text-neutral-400">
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
          <div key={index} className="space-y-2 rounded-lg border border-neutral-700 p-3">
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
          className="rounded-lg bg-white px-5 py-3 text-sm font-medium text-neutral-900 disabled:opacity-50">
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
            className="rounded-lg bg-white px-5 py-3 text-sm font-medium text-neutral-900 disabled:opacity-50">
            {busy ?? "Build my website"}
          </button>
          {built && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-green-400">Your site is ready — {built.length} pages.</p>
              <div className="flex flex-wrap gap-2">
                {built.map((page) => (
                  <button type="button" key={page} disabled={!!busy} onClick={() => openPage(page)}
                    className={`rounded-lg border border-neutral-700 px-3 py-1.5 text-sm disabled:opacity-50 ${
                      preview?.page === page ? "border-white bg-white text-neutral-900" : ""}`}>
                    {page.replace(".html", "") || "home"}
                  </button>
                ))}
              </div>
              {preview && (
                <iframe title={`Preview of ${preview.page}`} srcDoc={preview.html} sandbox=""
                  className="h-[600px] w-full rounded-lg border border-neutral-700 bg-white" />
              )}
            </div>
          )}
        </section>
      )}

      {built && domain && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">6. Point your domain at it</h2>
          {!domain.configured ? (
            <p className="text-sm text-neutral-400">Onixus still needs to finish setting up Cloudflare.</p>
          ) : !domain.connected ? (
            <>
              <p className="text-sm text-neutral-400">
                Connect your own Cloudflare account. Onixus never uses its own — your domain stays yours.
              </p>
              <button type="button" disabled={!!busy} onClick={connectDomain}
                className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">
                Connect Cloudflare
              </button>
            </>
          ) : !domain.selection?.name ? (
            <>
              <button type="button" disabled={!!busy} onClick={loadZones}
                className="rounded-lg border px-4 py-2 text-sm disabled:opacity-50">
                {zones ? "Refresh domains" : "Choose my domain"}
              </button>
              <ul className="space-y-2">
                {(zones ?? []).map((zone) => (
                  <li key={zone.id}>
                    <button type="button" disabled={!!busy} onClick={() => pickZone(zone)}
                      className="w-full rounded-lg border px-4 py-2 text-left text-sm disabled:opacity-50">
                      {zone.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="text-sm text-neutral-400">Using <strong>{domain.selection.name}</strong>.</p>
              <label className={label}>Where your site is hosted</label>
              <input className={input} value={target} onChange={(e) => setTarget(e.target.value)} />
              <p className="text-xs text-neutral-400">
                Vercel uses {DEFAULT_TARGET}. If you host somewhere else, paste the address they gave you.
              </p>
              <button type="button" disabled={!!busy} onClick={pointDomain}
                className="rounded-lg bg-white px-5 py-3 text-sm font-medium text-neutral-900 disabled:opacity-50">
                {busy ?? `Point ${domain.selection.name} at my site`}
              </button>
              {pointed && <p className="text-sm text-green-400">{pointed}</p>}
            </>
          )}
        </section>
      )}

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </main>
  );
}
