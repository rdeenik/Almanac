import { html, raw } from "hono/html";
import type { HtmlEscapedString } from "hono/utils/html";
import { ADMIN_CSS } from "./generated/styles.js";

type Body = HtmlEscapedString | Promise<HtmlEscapedString>;

// Outline icons (24x24, stroke). Drawn for this admin.
const ICON: Record<string, string> = {
  overview: "M3 13h8V3H3zm10 8h8V11h-8zM3 21h8v-6H3zm10-18v6h8V3z",
  services: "M4 6h16M4 12h16M4 18h10M18 16l2 2-2 2",
  apps: "M4 4h7v7H4zm9 0h7v7h-7zM4 13h7v7H4zm9 3.5h7M16.5 13v7",
  builders: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z",
  domains: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-9 9h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z",
  credentials: "M15 7a4 4 0 1 1-3.9 4.9L4 19v2h3v-2h2v-2h2l1.1-1.1A4 4 0 0 1 15 7zm1.5 2.5h.01",
  audit: "M9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2m-6 7h6m-6 4h4",
  external: "M14 4h6v6m0-6L10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
};
export const icon = (name: string, cls = "size-5") =>
  raw(`<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[name]}"/></svg>`);

const NAV = [
  ["overview", "/", "Overview"],
  ["services", "/services", "Services"],
  ["apps", "/apps", "Apps"],
  ["builders", "/builders", "Builders"],
  ["domains", "/domains", "Domains"],
  ["credentials", "/credentials", "Credentials"],
  ["audit", "/audit", "Audit log"],
] as const;

/** Which sidebar entry a page belongs to, from its title ("App portal.partner" → apps). */
function activeFor(title: string): string {
  const t = title.toLowerCase();
  if (t === "overview") return "overview";
  if (t.startsWith("audit")) return "audit";
  if (t.startsWith("credentials") || t.includes("secret")) return "credentials";
  for (const [key] of NAV) if (t.startsWith(key.replace(/s$/, ""))) return key;
  if (t.includes("builder key")) return "builders";
  if (t.includes("registration key")) return "services";
  return "";
}

const LOGO = raw(`<span class="logo-tile"><svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5V5a2 2 0 0 1 2-2h12v15H6.5A2.5 2.5 0 0 0 4 20.5 2.5 2.5 0 0 0 6.5 23H18"/><path d="m9 10 2.5-4.5L14 10m-4.2-1.3h3.4"/></svg></span>`);

export function page(title: string, email: string | null, body: Body) {
  const active = activeFor(title);
  const initials = (email ?? "?").split("@")[0].split(/[._-]/).map((p) => p[0] ?? "").join("").slice(0, 2).toUpperCase();
  return html`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${title} · Almanac admin</title><style>${raw(ADMIN_CSS)}</style></head>
<body class="min-h-screen bg-slate-100 font-sans text-slate-800 antialiased">
<div class="lg:flex">
<aside class="bg-slate-950 text-slate-300 lg:fixed lg:inset-y-0 lg:w-64 lg:overflow-y-auto">
  <div class="flex h-16 items-center gap-2.5 px-5">${LOGO}<div class="leading-tight"><div class="font-semibold text-white">Almanac</div><div class="text-xs text-slate-400">Admin console</div></div></div>
  <nav class="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:pb-6">
    ${NAV.map(([key, href, label]) => html`<a href="${href}" class="${key === active ? "bg-white/10 text-white shadow-inner ring-1 ring-white/10" : "text-slate-400 hover:bg-white/5 hover:text-white"} flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition">${icon(key, `size-5 ${key === active ? "text-fuchsia-300" : ""}`)}${label}</a>`)}
  </nav>
  <div class="mx-3 mb-6 hidden rounded-xl bg-linear-to-br from-indigo-500/20 via-violet-500/20 to-fuchsia-500/20 p-4 ring-1 ring-white/10 lg:block">
    <p class="text-sm font-semibold text-white">Public registry</p>
    <p class="mt-1 text-xs text-slate-400">See what builders see.</p>
    <a href="/go/registry" class="mt-3 inline-flex items-center gap-1 text-xs font-medium text-fuchsia-300 hover:text-fuchsia-200">Open Almanac ${icon("external", "size-3.5")}</a>
  </div>
</aside>
<div class="min-w-0 flex-1 lg:pl-64">
  <header class="sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-slate-200 bg-white/85 px-4 backdrop-blur-lg sm:px-8">
    <div class="min-w-0"><p class="text-xs font-medium uppercase tracking-wider text-violet-600">Almanac admin</p><h1 class="truncate text-lg font-semibold text-slate-900">${title}</h1></div>
    ${email ? html`<div class="ml-auto flex items-center gap-3"><span class="hidden text-sm text-slate-500 sm:inline">${email}</span><span class="brand-gradient flex size-9 items-center justify-center rounded-full text-sm font-semibold text-white">${initials}</span></div>` : ""}
  </header>
  <main class="space-y-6 px-4 py-8 sm:px-8">${body}</main>
</div>
</div></body></html>`;
}

/** A white card with an optional heading row. */
export function card(title: string | null, body: Body | Body[], extra: Body | string = "") {
  return html`<section class="card overflow-hidden">${title ? html`<div class="card-head"><h2 class="card-title">${title}</h2>${extra}</div>` : ""}<div class="card-body">${body}</div></section>`;
}

/** Status pill. */
export function pill(text: string, tone: "ok" | "warn" | "bad" | "brand" | "" = "") {
  return html`<span class="badge ${tone ? `badge-${tone}` : ""}">${tone === "ok" || tone === "bad" ? html`<span class="dot"></span>` : ""}${text}</span>`;
}
export const statusPill = (s: string) => pill(s, s === "active" || s === "valid" ? "ok" : s === "suspended" || s === "revoked" ? "bad" : s === "expired" ? "warn" : "");

/** One-time secret display. The value is rendered once and never stored or logged. */
export function secretBlock(label: string, secret: string, storeAs: string, workerHint: string) {
  const id = `s${Math.random().toString(36).slice(2)}`;
  return html`<section class="card overflow-hidden ring-2 ring-amber-300">
<div class="flex items-center gap-3 border-b border-amber-200 bg-amber-50 px-6 py-4"><span class="badge badge-warn">shown once</span><h2 class="font-semibold text-amber-900">${label}</h2></div>
<div class="card-body space-y-4">
<p class="text-sm text-slate-600">Copy it now; it can't be shown again.</p>
<div class="flex flex-col gap-2 sm:flex-row"><input class="input font-mono" id="${id}" type="text" readonly value="${secret}" onclick="this.select()">
<button class="btn btn-primary" type="button" onclick="navigator.clipboard.writeText(document.getElementById('${id}').value);this.textContent='Copied'">Copy</button></div>
<p class="text-sm text-slate-600">Store it as <code class="code">${storeAs}</code>, for example <code class="code">npx wrangler secret put ${storeAs}${workerHint}</code> and paste when prompted, or as a local environment variable. Never paste it into chat, code or commits.</p>
</div></section>`;
}
