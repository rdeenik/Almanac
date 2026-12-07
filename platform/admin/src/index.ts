import { Hono, type Context } from "hono";
import { html } from "hono/html";
import { Registry, ServiceStore, d1Sql, RegistryError, SANDBOX_TTL_DAYS, appUrl } from "@almanac/core";
import { PERSONAS, SCOPES } from "@purplestar/contracts";
import { adminIdentity, type AccessEnv } from "./access.js";
import { page, secretBlock, card, pill, statusPill, icon } from "./html.js";

export interface Env extends AccessEnv { DB: D1Database; PLATFORM_URL: string }
type V = { email: string };
type C = Context<{ Bindings: Env; Variables: V }>;

const app = new Hono<{ Bindings: Env; Variables: V }>();
const reg = (c: C) => new Registry(d1Sql(c.env.DB));
const store = (c: C) => new ServiceStore(d1Sql(c.env.DB));

app.use("*", async (c, next) => {
  c.header("cache-control", "no-store");
  c.header("x-frame-options", "DENY");
  // same-origin (not no-referrer): browsers then send a real Origin header on same-origin form posts.
  c.header("referrer-policy", "same-origin");
  const id = await adminIdentity(c.req.raw, c.env);
  if (!id.ok) {
    const body = html`<div class="card card-body max-w-xl space-y-3"><div class="callout callout-bad">${id.reason}</div>${id.email ? html`<p>Signed in as <strong>${id.email}</strong>.</p>` : ""}
<p class="text-sm text-slate-600">Ask an Almanac admin to add your email to <code class="code">ADMIN_EMAILS</code>.</p></div>`;
    if (c.req.path.startsWith("/api/")) return c.json({ error: "forbidden", reason: id.reason }, 403);
    return c.html(page("Access denied", null, body), 403);
  }
  // CSRF: state-changing requests must come from this origin.
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    if (!sameOrigin(c.req.raw)) return c.text("Cross-origin request refused", 403);
  }
  c.set("email", id.email);
  await next();
});

/** CSRF check for state-changing requests: the Origin must be this admin, or (when a browser sends no usable
 * Origin) Sec-Fetch-Site must say same-origin. Anything else, including a missing header, is refused. */
export function sameOrigin(req: Request): boolean {
  const host = new URL(req.url).host;
  const origin = req.headers.get("origin");
  if (origin && origin !== "null") {
    try { return new URL(origin).host === host; } catch { return false; }
  }
  return req.headers.get("sec-fetch-site") === "same-origin";
}

app.onError((err, c) => {
  if (err instanceof RegistryError) return c.html(page("Error", c.get("email") ?? null, html`<div class="callout callout-bad">${err.message}</div><p><a class="btn" href="javascript:history.back()">Back</a></p>`), err.status);
  console.error("admin error", err instanceof Error ? err.message : "error");
  return c.html(page("Error", null, html`<div class="callout callout-bad">Something went wrong.</div>`), 500);
});

const form = async (c: C) => {
  const f = await c.req.formData();
  return { get: (k: string) => String(f.get(k) ?? "").trim(), all: (k: string) => f.getAll(k).map(String) };
};
const checkboxes = (name: string, values: readonly string[], checked: string[] = []) =>
  html`<div class="flex flex-wrap gap-2">${values.map((v) => html`<label class="check"><input type="checkbox" name="${name}" value="${v}" ${checked.includes(v) ? "checked" : ""}> ${v}</label>`)}</div>`;
const field = (label: string, control: unknown, hint: unknown = "") =>
  html`<div><label class="label">${label}</label>${control}${hint ? html`<p class="hint">${hint}</p>` : ""}</div>`;
const table = (head: string[], rows: unknown, empty = "Nothing here yet.") =>
  html`<div class="table-wrap"><table class="tbl"><thead><tr>${head.map((h) => html`<th>${h}</th>`)}</tr></thead><tbody>${rows && (rows as unknown[]).length !== 0 ? rows : html`<tr><td class="empty" colspan="${head.length}">${empty}</td></tr>`}</tbody></table></div>`;
const actions = (...items: unknown[]) => html`<div class="flex min-w-max flex-wrap justify-end gap-1.5">${items}</div>`;
const postButton = (action: string, label: string, tone = "", hidden: Record<string, string> = {}) =>
  html`<form class="inline" method="post" action="${action}">${Object.entries(hidden).map(([k, v]) => html`<input type="hidden" name="${k}" value="${v}">`)}<button class="btn btn-sm ${tone}">${label}</button></form>`;
const formCard = (title: string, action: string, submit: string, fields: unknown) =>
  html`<form method="post" action="${action}" class="card overflow-hidden"><div class="card-head"><h2 class="card-title">${title}</h2></div><div class="card-body grid gap-5 md:grid-cols-2">${fields}</div><div class="flex justify-end border-t border-slate-100 bg-slate-50/60 px-6 py-4"><button class="btn btn-primary w-full whitespace-normal sm:w-auto">${submit}</button></div></form>`;
const intro = (text: unknown) => html`<p class="max-w-3xl text-sm text-slate-600">${text}</p>`;
const back = (href: string, label: string) => html`<p><a class="btn" href="${href}">← ${label}</a></p>`;
const day = (iso: string | null | undefined) => (iso ? iso.slice(0, 16).replace("T", " ") : "");
/** "2026-11-30 08:37 UTC" plus how long ago; "never" when no credential was ever used. */
const ago = (iso: string, now = Date.now()) => {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const seen = (iso: string | undefined) => (iso ? html`<span class="whitespace-nowrap">${day(iso)}</span><div class="text-xs text-slate-500">${ago(iso)}</div>` : html`<span class="text-slate-400">never</span>`);
const ID_RE = /^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$/;

app.get("/go/registry", (c) => c.redirect(c.env.PLATFORM_URL, 302));

app.get("/", async (c) => {
  const r = reg(c);
  const [expiring, services, clients, builders, creds, audit] = await Promise.all([r.expiringSoon(), r.listServices(), r.listClients(), r.listBuilders(), r.listCredentials(), r.listAudit(8)]);
  const now = Date.now();
  const valid = creds.filter((k) => !k.revoked_at && Date.parse(k.expires_at) > now).length;
  const apps = clients.filter((x) => x.type === "app");
  const stats: [string, string, number, string, string][] = [
    ["services", "Services", services.length, `${services.filter((s) => s.status === "active").length} active`, "/services"],
    ["apps", "Apps", apps.length, `${apps.filter((a) => a.sandbox).length} sandbox`, "/apps"],
    ["builders", "Builders", builders.length, `${builders.filter((b) => b.status === "active").length} active`, "/builders"],
    ["credentials", "Valid credentials", valid, `${expiring.length} expiring soon`, "/credentials"],
  ];
  return c.html(page("Overview", c.get("email"), html`
<div class="relative overflow-hidden rounded-2xl bg-slate-950 px-6 py-8 text-white shadow-lg sm:px-8">
  <div class="pointer-events-none absolute -right-16 -top-24 size-72 rounded-full bg-fuchsia-500/30 blur-3xl"></div>
  <div class="pointer-events-none absolute -bottom-24 left-1/3 size-72 rounded-full bg-indigo-500/30 blur-3xl"></div>
  <div class="relative"><p class="text-sm text-violet-200">Welcome back${c.get("email") ? `, ${c.get("email").split("@")[0]}` : ""}</p>
  <h2 class="mt-1 text-2xl font-semibold tracking-tight">Everything Almanac knows, in one place.</h2>
  <p class="mt-2 max-w-2xl text-sm text-slate-300">Manage services, apps, builders and credentials for <a class="underline decoration-white/30 hover:decoration-white" href="${c.env.PLATFORM_URL}">${c.env.PLATFORM_URL.replace(/^https?:\/\//, "")}</a>. Every action here is written to the audit log.</p></div>
</div>
<div class="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
${stats.map(([ic, label, n, sub, href]) => html`<a href="${href}" class="card group p-5 transition hover:-translate-y-0.5 hover:shadow-md">
  <div class="flex items-center justify-between"><span class="text-sm font-medium text-slate-500">${label}</span><span class="flex size-9 items-center justify-center rounded-lg bg-violet-50 text-violet-600 ring-1 ring-violet-100 group-hover:bg-violet-100">${icon(ic)}</span></div>
  <div class="mt-3 text-3xl font-semibold tracking-tight text-slate-900">${n}</div><div class="mt-1 text-xs text-slate-500">${sub}</div></a>`)}
</div>
<div class="grid gap-6 xl:grid-cols-5">
  <div class="xl:col-span-2">${card("Expiring within 14 days", expiring.length
    ? html`<ul class="divide-y divide-slate-100 text-sm">${expiring.map((e) => html`<li class="flex items-center justify-between gap-3 py-2.5"><span><span class="font-medium text-slate-800">${e.subject_id}</span> <span class="text-slate-500">${e.type}</span> <code class="code">${e.prefix}…</code></span>${pill(e.expires_at.slice(0, 10), "warn")}</li>`)}</ul>`
    : html`<div class="flex items-center gap-3 text-sm text-slate-600"><span class="flex size-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">✓</span>No credentials expire in the next 14 days.</div>`)}</div>
  <div class="xl:col-span-3">${card("Recent activity", html`<ul class="space-y-3 text-sm">${audit.map((a) => html`<li class="flex items-start gap-3"><span class="mt-1.5 size-2 shrink-0 rounded-full bg-violet-400"></span><div class="min-w-0"><span class="font-medium text-slate-800">${a.action}</span> ${a.subject ? html`<code class="code">${a.subject}</code>` : ""}<div class="truncate text-xs text-slate-500">${a.actor} · ${day(a.at)}</div></div></li>`)}</ul>`, html`<a class="text-sm font-medium text-violet-700 hover:underline" href="/audit">View all</a>`)}</div>
</div>`));
});

// ---------- Services ----------
app.get("/services", async (c) => {
  const r = reg(c);
  const [services, domains] = await Promise.all([r.listServices(), r.listDomains()]);
  const st = store(c);
  const lastSeen = await r.lastSeen();
  const info = new Map(await Promise.all(services.map(async (s) => [s.id, { versions: await st.versions(s.id), health: await st.latestHealth(s.id), consumers: (await st.consumers(s.id)).length }] as const)));
  return c.html(page("Services", c.get("email"), html`
${intro("Each service gets a registration key (for its build) and its own client credentials. Rotation keeps the old secret valid until the new one is first used. Last check-in is the latest time the service registered or got a token.")}
${table(["Service", "Team", "Allowed host", "Versions", "Health", "Last check-in", "Status", ""], services.map((s) => { const i = info.get(s.id)!; return html`<tr>
<td><a class="font-semibold text-slate-900 hover:text-violet-700" href="${c.env.PLATFORM_URL}/services/${s.id}">${s.name}</a><div class="font-mono text-xs text-slate-500">${s.id}</div></td>
<td>${s.owner_team}<div class="text-xs text-slate-500">${s.contact_email}</div></td>
<td class="whitespace-nowrap"><code class="code">${s.allowed_host}</code></td>
<td><div class="flex flex-wrap gap-1">${i.versions.length ? i.versions.slice(0, 4).map((v) => pill(v.version, v.status === "active" ? "brand" : "")) : html`<span class="text-slate-400">not registered</span>`}</div>${i.consumers ? html`<div class="mt-1 text-xs text-slate-500">${i.consumers} consumer(s)</div>` : ""}</td>
<td>${i.health ? html`${pill(i.health.ok ? "healthy" : "down", i.health.ok ? "ok" : "bad")}<div class="mt-1 text-xs text-slate-500">${day(i.health.checked_at)}</div>` : pill("unknown")}</td>
<td>${seen(lastSeen[s.id])}</td>
<td>${statusPill(s.status)}</td>
<td>${actions(postButton(`/services/${s.id}/status`, s.status === "active" ? "Suspend" : "Activate", s.status === "active" ? "btn-danger" : "", { status: s.status === "active" ? "suspended" : "active" }), postButton(`/services/${s.id}/rotate-registration`, "Rotate registration key"), postButton(`/clients/${s.id}/rotate`, "Rotate client secret"))}</td></tr>`; }), "No services yet. Create the first one below.")}
${formCard("Create a service", "/services", "Create service, registration key and client credentials", html`
${field("Service ID", html`<input class="input" type="text" name="id" placeholder="${domains[0]?.name ?? "sales"}.quote" required pattern="[a-z][a-z0-9]*\\.[a-z][a-z0-9-]*">`, `Allowed domains: ${domains.map((d) => d.name).join(", ")}`)}
${field("Name", html`<input class="input" type="text" name="name" required>`)}
${field("Owning team", html`<input class="input" type="text" name="owner_team" required>`)}
${field("Contact email", html`<input class="input" type="email" name="contact_email" required>`)}
${field("Allowed host", html`<input class="input" type="text" name="allowed_host" placeholder="sales-quote.&lt;sub&gt;.workers.dev" required>`)}
${field("Service client persona", html`<select class="input" name="persona">${PERSONAS.map((p) => html`<option ${p === "seller" ? "selected" : ""}>${p}</option>`)}</select>`, "Used when this service calls other services with its own credentials.")}
<div class="md:col-span-2">${field("Service client scopes", checkboxes("scopes", SCOPES))}</div>`)}`));
});

app.post("/services", async (c) => {
  const f = await form(c);
  const id = f.get("id");
  if (!ID_RE.test(id)) throw new RegistryError(400, "Service ID must look like sales.quote");
  const host = f.get("allowed_host").toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(host)) throw new RegistryError(400, "Allowed host must be a hostname");
  const r = reg(c), actor = c.get("email");
  await r.createService({ id, name: f.get("name"), domain: id.split(".")[0], owner_team: f.get("owner_team"), contact_email: f.get("contact_email"), allowed_host: host }, actor);
  await r.createClient({ id, type: "service", name: f.get("name"), persona: f.get("persona") as never, scopes: f.all("scopes"), audiences: [], sandbox: false, created_by: actor }, actor);
  const regKey = await r.issueCredential("service_registration", id, actor);
  const client = await r.issueCredential("service", id, actor);
  return c.html(page(`Service ${id} created`, actor, html`
<div class="callout callout-info">Store these as <strong>Workers Builds secrets</strong> on the <code class="code">${id}</code> Worker's build (registration key) and as Worker secrets (client credentials).</div>
${secretBlock("Registration key", regKey.secret, "ALMANAC_REGISTRATION_KEY", " (Workers Builds variable, build only)")}
${card("Client ID", html`<p class="text-sm"><code class="code">${id}</code> <span class="text-slate-500">(store as <code class="code">SERVICE_CLIENT_ID</code>)</span></p>`)}
${secretBlock("Client secret", client.secret, "SERVICE_CLIENT_SECRET", "")}
${back("/services", "Back to services")}`));
});

app.post("/services/:id/status", async (c) => {
  const f = await form(c);
  await reg(c).setServiceStatus(c.req.param("id"), f.get("status") === "active" ? "active" : "suspended", c.get("email"));
  return c.redirect("/services", 303);
});
app.post("/services/:id/rotate-registration", async (c) => {
  const id = c.req.param("id");
  const { secret } = await reg(c).rotateCredential("service_registration", id, c.get("email"));
  return c.html(page(`New registration key for ${id}`, c.get("email"), html`${secretBlock("Registration key", secret, "ALMANAC_REGISTRATION_KEY", "")}<div class="callout callout-info">The previous key stays valid until the new one is first used, and at most 24 hours. Then it is revoked automatically.</div>${back("/services", "Back to services")}`));
});

// ---------- Apps ----------
app.get("/apps", async (c) => {
  const clients = (await reg(c).listClients()).filter((x) => x.type === "app");
  const [services, lastSeen] = await Promise.all([reg(c).listServices(), reg(c).lastSeen()]);
  return c.html(page("Apps", c.get("email"), html`
${intro("Apps get tokens with client credentials. The persona is fixed per app and comes only from the signed token. Last check-in is the latest time the app got a token.")}
${table(["App", "Persona", "Scopes", "Audiences", "Created by", "Last check-in", "Status", ""], clients.map((a) => html`<tr>
<td><a class="font-mono font-semibold text-slate-900 hover:text-violet-700" href="/apps/${a.id}">${a.id}</a>${a.sandbox ? html` ${pill("sandbox", "warn")}` : ""}<div class="text-xs text-slate-500">${a.name ?? ""}</div>${a.url ? html`<a class="text-xs font-medium text-violet-700 hover:underline" href="${a.url}" target="_blank" rel="noopener noreferrer">Open app ↗<span class="sr-only"> (opens in a new tab)</span></a>` : ""}</td>
<td>${pill(a.persona, "brand")}</td>
<td><div class="flex max-w-xs flex-wrap gap-1">${a.scopes.map((s) => html`<code class="code text-xs">${s}</code>`)}</div></td>
<td><div class="flex flex-wrap gap-1">${a.audiences.map((s) => html`<code class="code text-xs">${s}</code>`)}</div></td>
<td class="text-xs text-slate-500">${a.created_by}</td>
<td>${seen(lastSeen[a.id])}</td>
<td>${statusPill(a.status)}</td>
<td>${actions(postButton(`/clients/${a.id}/rotate`, "Rotate secret"), html`<a class="btn btn-sm" href="/apps/${a.id}">${a.sandbox ? "Promote" : "Edit"}</a>`, html`<a class="btn btn-sm btn-danger" href="/apps/${a.id}/delete">Delete</a>`)}</td></tr>`), "No apps yet.")}
${formCard("Create an app", "/apps", "Create app and client secret", html`
${field("App ID", html`<input class="input" type="text" name="id" placeholder="portal.partner" required pattern="[a-z][a-z0-9]*\\.[a-z][a-z0-9-]*">`)}
${field("Name", html`<input class="input" type="text" name="name">`)}
${field("App URL", html`<input class="input" type="url" name="url" placeholder="https://partner-portal.example.workers.dev/">`, "Optional. Where the app is opened; shown with an Open link here and on the registry's Apps page.")}
${field("Persona", html`<select class="input" name="persona">${PERSONAS.map((p) => html`<option>${p}</option>`)}</select>`, "Fixed for every token this app gets.")}
<div></div>
<div class="md:col-span-2">${field("Scopes", checkboxes("scopes", SCOPES))}</div>
<div class="md:col-span-2">${field("Audiences", checkboxes("audiences", services.map((s) => s.id)), "Services this app may call.")}</div>`)}`));
});

app.post("/apps", async (c) => {
  const f = await form(c);
  const id = f.get("id");
  if (!ID_RE.test(id)) throw new RegistryError(400, "App ID must look like portal.partner");
  const persona = f.get("persona");
  if (!PERSONAS.includes(persona as never)) throw new RegistryError(400, "Unknown persona");
  const actor = c.get("email"), r = reg(c);
  await r.createClient({ id, type: "app", name: f.get("name") || null, url: appUrl(f.get("url")), persona: persona as never, scopes: f.all("scopes").filter((s) => SCOPES.includes(s as never)), audiences: f.all("audiences"), sandbox: false, created_by: actor }, actor);
  const { secret } = await r.issueCredential("app", id, actor);
  return c.html(page(`App ${id} created`, actor, html`${card("Client ID", html`<p class="text-sm"><code class="code">${id}</code> <span class="text-slate-500">(store as <code class="code">APP_CLIENT_ID</code>)</span></p>`)}${secretBlock("Client secret", secret, "APP_CLIENT_SECRET", "")}${back("/apps", "Back to apps")}`));
});

app.get("/apps/:id", async (c) => {
  const r = reg(c);
  const a = await r.getClient(c.req.param("id"));
  if (!a) throw new RegistryError(404, "App not found");
  const services = await r.listServices();
  return c.html(page(`App ${a.id}`, c.get("email"), html`
${back("/apps", "All apps")}
${a.url ? html`<p><a class="btn" href="${a.url}" target="_blank" rel="noopener noreferrer">Open app ↗<span class="sr-only"> (opens in a new tab)</span></a></p>` : ""}
${formCard(a.sandbox ? "Promote sandbox app" : "Edit app", `/apps/${a.id}`, "Save", html`
${field("App URL", html`<input class="input" type="url" name="url" value="${a.url ?? ""}" placeholder="https://…">`, "Optional. Leave empty for apps opened from a shared link.")}
<div></div>
${field("Persona", html`<select class="input" name="persona">${PERSONAS.map((p) => html`<option ${p === a.persona ? "selected" : ""}>${p}</option>`)}</select>`)}
${field("Status", html`<select class="input" name="status"><option ${a.status === "active" ? "selected" : ""}>active</option><option ${a.status === "suspended" ? "selected" : ""}>suspended</option></select>`)}
<div class="md:col-span-2">${field("Scopes", checkboxes("scopes", SCOPES, a.scopes))}</div>
<div class="md:col-span-2">${field("Audiences", checkboxes("audiences", services.map((s) => s.id), a.audiences))}</div>
<div><label class="check"><input type="checkbox" name="sandbox" value="1" ${a.sandbox ? "checked" : ""}> Sandbox</label></div>`)}
<p><a class="text-sm font-medium text-violet-700 hover:underline" href="/credentials?subject=${a.id}">Credentials for ${a.id} →</a></p>`));
});

app.post("/apps/:id", async (c) => {
  const f = await form(c);
  const persona = f.get("persona");
  if (!PERSONAS.includes(persona as never)) throw new RegistryError(400, "Unknown persona");
  await reg(c).updateClient(c.req.param("id"), {
    persona: persona as never, scopes: f.all("scopes").filter((s) => SCOPES.includes(s as never)), audiences: f.all("audiences"),
    sandbox: f.get("sandbox") === "1", status: f.get("status") === "suspended" ? "suspended" : "active", url: appUrl(f.get("url")),
  }, c.get("email"));
  return c.redirect("/apps", 303);
});

// Deleting an app (portal or sandbox) revokes its secrets at once and removes it; the audit log keeps the record.
// A confirmation page first: the admin types the app ID. Service clients are removed with their service, not here.
app.get("/apps/:id/delete", async (c) => {
  const r = reg(c);
  const a = await r.getClient(c.req.param("id"));
  if (!a || a.type !== "app") throw new RegistryError(404, "App not found");
  const last = (await r.lastSeen())[a.id];
  return c.html(page(`Delete app ${a.id}`, c.get("email"), html`
${back("/apps", "All apps")}
<form method="post" action="/apps/${a.id}/delete" class="card overflow-hidden">
<div class="card-head"><h2 class="card-title">Delete ${a.id}?</h2></div>
<div class="card-body grid gap-4 text-sm text-slate-700">
<p>${a.name ? html`<b>${a.name}</b>, ` : ""}persona ${pill(a.persona, "brand")}${a.sandbox ? html` ${pill("sandbox", "warn")}` : ""}, created by ${a.created_by} on ${day(a.created_at)}. Last check-in: ${last ? `${day(last)} UTC (${ago(last)})` : "never"}.</p>
<p>Its client secrets are revoked at once, so whatever uses this app (a portal's <code class="code">APP_CLIENT_ID</code>) stops getting tokens within 15 minutes, when its cached token expires. This can't be undone; the audit log keeps the record. To pause an app instead, set it to suspended under Edit.</p>
${field("Type the app ID to confirm", html`<input class="input" type="text" name="confirm" required autocomplete="off" placeholder="${a.id}">`)}
</div>
<div class="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4"><a class="btn" href="/apps">Cancel</a><button class="btn btn-danger">Delete app</button></div>
</form>`));
});
app.post("/apps/:id/delete", async (c) => {
  const r = reg(c);
  const a = await r.getClient(c.req.param("id"));
  if (!a || a.type !== "app") throw new RegistryError(404, "App not found");
  if ((await form(c)).get("confirm") !== a.id) throw new RegistryError(400, `Type ${a.id} to confirm the deletion.`);
  await r.deleteClient(a.id, c.get("email"));
  return c.redirect("/apps", 303);
});

app.post("/clients/:id/rotate", async (c) => {
  const r = reg(c);
  const client = await r.getClient(c.req.param("id"));
  if (!client) throw new RegistryError(404, "Client not found");
  const { secret } = await r.rotateCredential(client.type === "service" ? "service" : "app", client.id, c.get("email"));
  return c.html(page(`New client secret for ${client.id}`, c.get("email"), html`${secretBlock("Client secret", secret, client.type === "service" ? "SERVICE_CLIENT_SECRET" : "APP_CLIENT_SECRET", "")}<div class="callout callout-info">The previous secret stays valid until the new one is first used, and at most 24 hours. Then it is revoked automatically.</div>${back(client.type === "service" ? "/services" : "/apps", "Back")}`));
});

// ---------- Builders ----------
app.get("/builders", async (c) => {
  const builders = await reg(c).listBuilders();
  return c.html(page("Builders", c.get("email"), html`
${intro(`Builders and their agents use a builder key for Almanac write tools (sandbox apps, app registration). Sandbox apps get the customer persona and read scopes only, for ${SANDBOX_TTL_DAYS} days. To remove a builder, suspend them first.`)}
${table(["Builder", "Email", "Status", ""], builders.map((b) => html`<tr>
<td><div class="flex items-center gap-3"><span class="brand-gradient flex size-8 items-center justify-center rounded-full text-xs font-semibold text-white">${b.name.split(/\s+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase()}</span><div><div class="font-semibold text-slate-900">${b.name}</div><div class="font-mono text-xs text-slate-500">${b.id}</div></div></div></td>
<td>${b.email}</td><td>${statusPill(b.status)}</td>
<td>${actions(postButton(`/builders/${b.id}/rotate`, "Issue or rotate key"), postButton(`/builders/${b.id}/status`, b.status === "active" ? "Suspend" : "Activate", b.status === "active" ? "btn-danger" : "", { status: b.status === "active" ? "suspended" : "active" }), html`<a class="btn btn-sm" href="/credentials?subject=${b.id}">Keys</a>`, b.status === "suspended" ? html`<a class="btn btn-sm btn-danger" href="/builders/${b.id}/delete">Remove</a>` : "")}</td></tr>`), "No builders yet.")}
${formCard("Add a builder", "/builders", "Add builder and issue key", html`
${field("Builder ID", html`<input class="input" type="text" name="id" placeholder="jdoe" required pattern="[a-z][a-z0-9-]{1,40}">`)}
${field("Name", html`<input class="input" type="text" name="name" required>`)}
${field("Email", html`<input class="input" type="email" name="email" required>`)}`)}`));
});
app.post("/builders", async (c) => {
  const f = await form(c);
  const id = f.get("id");
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(id)) throw new RegistryError(400, "Builder ID: lowercase letters, digits and dashes");
  const r = reg(c), actor = c.get("email");
  await r.createBuilder({ id, name: f.get("name"), email: f.get("email") }, actor);
  const { secret } = await r.issueCredential("builder", id, actor);
  return c.html(page(`Builder ${id} added`, actor, html`${secretBlock("Builder key", secret, "ALMANAC_BUILDER_KEY", "")}<div class="callout callout-info">For Claude Code, store it as a local environment variable, for example in your shell profile: <code class="code">export ALMANAC_BUILDER_KEY=…</code></div>${back("/builders", "Back to builders")}`));
});
app.post("/builders/:id/rotate", async (c) => {
  const id = c.req.param("id");
  if (!(await reg(c).getBuilder(id))) throw new RegistryError(404, "Builder not found");
  const { secret } = await reg(c).rotateCredential("builder", id, c.get("email"));
  return c.html(page(`New builder key for ${id}`, c.get("email"), html`${secretBlock("Builder key", secret, "ALMANAC_BUILDER_KEY", "")}<div class="callout callout-info">Any previous key stays valid until the new one is first used, and at most 24 hours. Then it is revoked automatically.</div>${back("/builders", "Back to builders")}`));
});

// Removing a builder: only once suspended, and after typing the builder ID. Keys are revoked, sandbox apps deleted.
app.get("/builders/:id/delete", async (c) => {
  const r = reg(c);
  const b = await r.getBuilder(c.req.param("id"));
  if (!b) throw new RegistryError(404, "Builder not found");
  if (b.status !== "suspended") throw new RegistryError(409, `Suspend ${b.id} before removing them.`);
  const apps = await r.sandboxAppsOf(b.id);
  return c.html(page(`Remove builder ${b.id}`, c.get("email"), html`
${back("/builders", "All builders")}
<form method="post" action="/builders/${b.id}/delete" class="card overflow-hidden">
<div class="card-head"><h2 class="card-title">Remove ${b.name} (${b.id})?</h2></div>
<div class="card-body grid gap-4 text-sm text-slate-700">
<p>${b.email}, suspended. Their builder keys are revoked, and their MCP sign-ins stop working.</p>
<p>${apps.length ? html`Their ${apps.length} sandbox app${apps.length === 1 ? "" : "s"} (${apps.map((a, i) => html`${i ? ", " : ""}<code class="code">${a.id}</code>`)}) ${apps.length === 1 ? "is" : "are"} deleted too, with ${apps.length === 1 ? "its" : "their"} secrets.` : "They have no sandbox apps."} Apps that were promoted stay.</p>
<p>This can't be undone; the audit log keeps everything they did. You can add the same ID again later as a new builder. Also remove their email from the Almanac builders Access policy if they shouldn't sign in to Cloudflare Access any more.</p>
${field("Type the builder ID to confirm", html`<input class="input" type="text" name="confirm" required autocomplete="off" placeholder="${b.id}">`)}
</div>
<div class="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-6 py-4"><a class="btn" href="/builders">Cancel</a><button class="btn btn-danger">Remove builder</button></div>
</form>`));
});
app.post("/builders/:id/delete", async (c) => {
  const id = c.req.param("id");
  if ((await form(c)).get("confirm") !== id) throw new RegistryError(400, `Type ${id} to confirm the removal.`);
  await reg(c).deleteBuilder(id, c.get("email"));
  return c.redirect("/builders", 303);
});

app.post("/builders/:id/status", async (c) => {
  const f = await form(c);
  await reg(c).setBuilderStatus(c.req.param("id"), f.get("status") === "active" ? "active" : "suspended", c.get("email"));
  return c.redirect("/builders", 303);
});

// ---------- Domains ----------
app.get("/domains", async (c) => {
  const domains = await reg(c).listDomains();
  return c.html(page("Domains", c.get("email"), html`
${intro(html`Service IDs are <code class="code">&lt;domain&gt;.&lt;name&gt;</code>. Only domains on this list can be used.`)}
${table(["Domain", "Owner"], domains.map((d) => html`<tr><td><code class="code">${d.name}</code></td><td>${d.owner}</td></tr>`), "No domains yet.")}
${formCard("Add a domain", "/domains", "Add domain", html`
${field("Domain", html`<input class="input" type="text" name="name" required pattern="[a-z][a-z0-9]{1,30}" placeholder="support">`)}
${field("Owner", html`<input class="input" type="text" name="owner" required placeholder="Support platform team">`)}`)}`));
});
app.post("/domains", async (c) => {
  const f = await form(c);
  await reg(c).addDomain(f.get("name"), f.get("owner"), c.get("email"));
  return c.redirect("/domains", 303);
});

// ---------- Credentials and audit ----------
app.get("/credentials", async (c) => {
  const subject = c.req.query("subject");
  const creds = await reg(c).listCredentials(subject || undefined);
  const now = Date.now();
  return c.html(page(subject ? `Credentials for ${subject}` : "Credentials", c.get("email"), html`
${intro("Only the first 8 characters and a SHA-256 hash are stored. A credential's first use revokes older ones of the same subject and type.")}
${subject ? html`<p><a class="btn" href="/credentials">← All credentials</a></p>` : ""}
${table(["Type", "Subject", "Prefix", "Created", "Expires", "Last used", "State", ""], creds.map((k) => {
  const state = k.revoked_at ? "revoked" : Date.parse(k.expires_at) <= now ? "expired" : "valid";
  return html`<tr><td>${pill(k.type)}</td><td><a class="font-mono text-slate-900 hover:text-violet-700" href="/credentials?subject=${k.subject_id}">${k.subject_id}</a></td><td><code class="code">${k.prefix}…</code></td><td class="whitespace-nowrap">${day(k.created_at)}<div class="text-xs text-slate-500">${k.created_by}</div></td><td class="whitespace-nowrap">${day(k.expires_at)}</td><td class="whitespace-nowrap ${k.last_used_at ? "" : "text-slate-400"}">${day(k.last_used_at) || "never"}</td><td>${statusPill(state)}</td>
<td>${state === "valid" ? actions(postButton(`/credentials/${k.id}/revoke`, "Revoke", "btn-danger")) : ""}</td></tr>`;
}), "No credentials.")}`));
});
app.post("/credentials/:id/revoke", async (c) => {
  await reg(c).revokeCredential(c.req.param("id"), c.get("email"));
  return c.redirect("/credentials", 303);
});
app.get("/audit", async (c) => {
  const q = (c.req.query("q") ?? "").toLowerCase();
  const rows = (await reg(c).listAudit(q ? 1000 : 300)).filter((r) => !q || `${r.actor} ${r.action} ${r.subject ?? ""}`.toLowerCase().includes(q)).slice(0, 300);
  return c.html(page("Audit log", c.get("email"), html`
<form method="get" action="/audit" class="card flex flex-col gap-3 p-3 sm:flex-row"><input class="input flex-1" type="search" name="q" value="${q}" placeholder="Filter by actor, action or subject" aria-label="Filter"><button class="btn btn-primary">Filter</button></form>
${intro("Every admin action and every check-in: agents (mcp.*), builds and installs (download), apps and services (token.issue, api.*, service.register), page views (web.view) and credential use.")}
<p class="flex flex-wrap gap-2 text-sm">${[["All", ""], ["Agents", "mcp."], ["Downloads", "download"], ["Tokens", "token."], ["API", "api."], ["Registrations", "service.register"], ["Page views", "web.view"], ["Refusals", "refused"]].map(([label, f]) => html`<a class="btn${f === q ? " btn-primary" : ""}" href="/audit${f ? `?q=${encodeURIComponent(f)}` : ""}">${label}</a>`)}</p>
${table(["When", "Actor", "Action", "Subject", "Details"], rows.map((r) => html`<tr><td class="whitespace-nowrap text-slate-500">${r.at.slice(0, 19).replace("T", " ")}</td><td><code class="code">${r.actor}</code></td><td class="font-medium text-slate-800">${r.action}</td><td>${r.subject ?? ""}</td><td class="max-w-md break-all font-mono text-xs text-slate-500">${r.details ?? ""}</td></tr>`), "No matching entries.")}`));
});

// JSON admin API (same protection as the pages).
app.get("/api/clients", async (c) => c.json(await reg(c).listClients()));
app.get("/api/audit", async (c) => c.json(await reg(c).listAudit(500)));

export default app;
