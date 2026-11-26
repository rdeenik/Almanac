import { Hono, type Context } from "hono";
import { html } from "hono/html";
import { Registry, d1Sql, RegistryError, SANDBOX_TTL_DAYS } from "@almanac/core";
import { PERSONAS, SCOPES } from "@everpure/contracts";
import { adminIdentity, type AccessEnv } from "./access.js";
import { page, secretBlock } from "./html.js";

export interface Env extends AccessEnv { DB: D1Database; PLATFORM_URL: string }
type V = { email: string };
type C = Context<{ Bindings: Env; Variables: V }>;

const app = new Hono<{ Bindings: Env; Variables: V }>();
const reg = (c: C) => new Registry(d1Sql(c.env.DB));

app.use("*", async (c, next) => {
  c.header("cache-control", "no-store");
  c.header("x-frame-options", "DENY");
  c.header("referrer-policy", "no-referrer");
  const id = await adminIdentity(c.req.raw, c.env);
  if (!id.ok) {
    const body = html`<p>${id.reason}</p>${id.email ? html`<p>Signed in as <strong>${id.email}</strong>.</p>` : ""}
<p>Ask an Almanac admin to add your email to <code>ADMIN_EMAILS</code>.</p>`;
    if (c.req.path.startsWith("/api/")) return c.json({ error: "forbidden", reason: id.reason }, 403);
    return c.html(page("Access denied", null, body), 403);
  }
  // CSRF: state-changing requests must come from this origin.
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    if (!origin || new URL(origin).host !== new URL(c.req.url).host) return c.text("Cross-origin request refused", 403);
  }
  c.set("email", id.email);
  await next();
});

app.onError((err, c) => {
  if (err instanceof RegistryError) return c.html(page("Error", c.get("email") ?? null, html`<p>${err.message}</p><p><a href="javascript:history.back()">Back</a></p>`), err.status);
  console.error("admin error", err instanceof Error ? err.message : "error");
  return c.html(page("Error", null, html`<p>Something went wrong.</p>`), 500);
});

const form = async (c: C) => {
  const f = await c.req.formData();
  return { get: (k: string) => String(f.get(k) ?? "").trim(), all: (k: string) => f.getAll(k).map(String) };
};
const checkboxes = (name: string, values: readonly string[], checked: string[] = []) =>
  values.map((v) => html`<label style="display:inline-block;margin-right:12px"><input type="checkbox" name="${name}" value="${v}" ${checked.includes(v) ? "checked" : ""}> ${v}</label>`);
const ID_RE = /^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$/;

app.get("/", async (c) => {
  const expiring = await reg(c).expiringSoon();
  return c.html(page("Overview", c.get("email"), html`
<p>Manage services, apps, builders and credentials for Almanac at <a href="${c.env.PLATFORM_URL}">${c.env.PLATFORM_URL}</a>.</p>
${expiring.length ? html`<div class="warn"><strong>Expiring within 14 days</strong><ul>${expiring.map((e) => html`<li>${e.type} for ${e.subject_id} (<code>${e.prefix}…</code>) on ${e.expires_at.slice(0, 10)}</li>`)}</ul></div>` : html`<p class="muted">No credentials expire in the next 14 days.</p>`}`));
});

// ---------- Services ----------
app.get("/services", async (c) => {
  const r = reg(c);
  const [services, domains] = await Promise.all([r.listServices(), r.listDomains()]);
  return c.html(page("Services", c.get("email"), html`
<table><tr><th>ID</th><th>Name</th><th>Team</th><th>Allowed host</th><th>Status</th><th></th></tr>
${services.map((s) => html`<tr><td><code>${s.id}</code></td><td>${s.name}</td><td>${s.owner_team}<br><span class="muted">${s.contact_email}</span></td><td><code>${s.allowed_host}</code></td><td>${s.status}</td>
<td><form class="inline" method="post" action="/services/${s.id}/status"><input type="hidden" name="status" value="${s.status === "active" ? "suspended" : "active"}"><button>${s.status === "active" ? "Suspend" : "Activate"}</button></form>
<form class="inline" method="post" action="/services/${s.id}/rotate-registration"><button>Rotate registration key</button></form>
<form class="inline" method="post" action="/clients/${s.id}/rotate"><button>Rotate client secret</button></form></td></tr>`)}
</table>
<form method="post" action="/services"><fieldset><legend>Create a service</legend>
<label>Service ID <input type="text" name="id" placeholder="${domains[0]?.name ?? "sales"}.quote" required pattern="[a-z][a-z0-9]*\\.[a-z][a-z0-9-]*"> <span class="muted">Allowed domains: ${domains.map((d) => d.name).join(", ")}</span></label>
<label>Name <input type="text" name="name" required></label>
<label>Owning team <input type="text" name="owner_team" required></label>
<label>Contact email <input type="email" name="contact_email" required></label>
<label>Allowed host <input type="text" name="allowed_host" placeholder="sales-quote.&lt;sub&gt;.workers.dev" required></label>
<label>Service client persona <select name="persona">${PERSONAS.map((p) => html`<option ${p === "seller" ? "selected" : ""}>${p}</option>`)}</select> <span class="muted">used when this service calls other services with its own credentials</span></label>
<div>Service client scopes: ${checkboxes("scopes", SCOPES)}</div>
<button>Create service, registration key and client credentials</button></fieldset></form>`));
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
<p>Store these as <strong>Workers Builds secrets</strong> on the <code>${id}</code> Worker's build (registration key) and as Worker secrets (client credentials).</p>
${secretBlock("Registration key", regKey.secret, "ALMANAC_REGISTRATION_KEY", " (Workers Builds variable, build only)")}
<p>Client ID: <code>${id}</code> (store as <code>SERVICE_CLIENT_ID</code>)</p>
${secretBlock("Client secret", client.secret, "SERVICE_CLIENT_SECRET", "")}
<p><a href="/services">Back to services</a></p>`));
});

app.post("/services/:id/status", async (c) => {
  const f = await form(c);
  await reg(c).setServiceStatus(c.req.param("id"), f.get("status") === "active" ? "active" : "suspended", c.get("email"));
  return c.redirect("/services", 303);
});
app.post("/services/:id/rotate-registration", async (c) => {
  const id = c.req.param("id");
  const { secret } = await reg(c).rotateCredential("service_registration", id, c.get("email"));
  return c.html(page(`New registration key for ${id}`, c.get("email"), html`${secretBlock("Registration key", secret, "ALMANAC_REGISTRATION_KEY", "")}<p>The previous key stays valid for 24 hours.</p><p><a href="/services">Back</a></p>`));
});

// ---------- Apps ----------
app.get("/apps", async (c) => {
  const clients = (await reg(c).listClients()).filter((x) => x.type === "app");
  const services = await reg(c).listServices();
  return c.html(page("Apps", c.get("email"), html`
<table><tr><th>App ID</th><th>Persona</th><th>Scopes</th><th>Audiences</th><th>Sandbox</th><th>Status</th><th></th></tr>
${clients.map((a) => html`<tr><td><code>${a.id}</code><br><span class="muted">${a.name ?? ""}</span></td><td>${a.persona}</td><td>${a.scopes.join(" ")}</td><td>${a.audiences.join(" ")}</td><td>${a.sandbox ? "yes" : "no"}</td><td>${a.status}</td>
<td><form class="inline" method="post" action="/clients/${a.id}/rotate"><button>Rotate secret</button></form> <a href="/apps/${a.id}">Edit or promote</a></td></tr>`)}
</table>
<form method="post" action="/apps"><fieldset><legend>Create an app</legend>
<label>App ID <input type="text" name="id" placeholder="portal.partner" required pattern="[a-z][a-z0-9]*\\.[a-z][a-z0-9-]*"></label>
<label>Name <input type="text" name="name"></label>
<label>Persona (fixed for every token this app gets) <select name="persona">${PERSONAS.map((p) => html`<option>${p}</option>`)}</select></label>
<div>Scopes: ${checkboxes("scopes", SCOPES)}</div>
<div>Audiences (services it may call): ${checkboxes("audiences", services.map((s) => s.id))}</div>
<button>Create app and client secret</button></fieldset></form>`));
});

app.post("/apps", async (c) => {
  const f = await form(c);
  const id = f.get("id");
  if (!ID_RE.test(id)) throw new RegistryError(400, "App ID must look like portal.partner");
  const persona = f.get("persona");
  if (!PERSONAS.includes(persona as never)) throw new RegistryError(400, "Unknown persona");
  const actor = c.get("email"), r = reg(c);
  await r.createClient({ id, type: "app", name: f.get("name") || null, persona: persona as never, scopes: f.all("scopes").filter((s) => SCOPES.includes(s as never)), audiences: f.all("audiences"), sandbox: false, created_by: actor }, actor);
  const { secret } = await r.issueCredential("app", id, actor);
  return c.html(page(`App ${id} created`, actor, html`<p>Client ID: <code>${id}</code> (store as <code>APP_CLIENT_ID</code>)</p>${secretBlock("Client secret", secret, "APP_CLIENT_SECRET", "")}<p><a href="/apps">Back to apps</a></p>`));
});

app.get("/apps/:id", async (c) => {
  const r = reg(c);
  const a = await r.getClient(c.req.param("id"));
  if (!a) throw new RegistryError(404, "App not found");
  const services = await r.listServices();
  return c.html(page(`App ${a.id}`, c.get("email"), html`
<form method="post" action="/apps/${a.id}"><fieldset><legend>${a.sandbox ? "Promote sandbox app" : "Edit app"}</legend>
<label>Persona <select name="persona">${PERSONAS.map((p) => html`<option ${p === a.persona ? "selected" : ""}>${p}</option>`)}</select></label>
<div>Scopes: ${checkboxes("scopes", SCOPES, a.scopes)}</div>
<div>Audiences: ${checkboxes("audiences", services.map((s) => s.id), a.audiences)}</div>
<label><input type="checkbox" name="sandbox" value="1" ${a.sandbox ? "checked" : ""}> Sandbox</label>
<label>Status <select name="status"><option ${a.status === "active" ? "selected" : ""}>active</option><option ${a.status === "suspended" ? "selected" : ""}>suspended</option></select></label>
<button>Save</button></fieldset></form>
<p><a href="/credentials?subject=${a.id}">Credentials for ${a.id}</a></p>`));
});

app.post("/apps/:id", async (c) => {
  const f = await form(c);
  const persona = f.get("persona");
  if (!PERSONAS.includes(persona as never)) throw new RegistryError(400, "Unknown persona");
  await reg(c).updateClient(c.req.param("id"), {
    persona: persona as never, scopes: f.all("scopes").filter((s) => SCOPES.includes(s as never)), audiences: f.all("audiences"),
    sandbox: f.get("sandbox") === "1", status: f.get("status") === "suspended" ? "suspended" : "active",
  }, c.get("email"));
  return c.redirect("/apps", 303);
});

app.post("/clients/:id/rotate", async (c) => {
  const r = reg(c);
  const client = await r.getClient(c.req.param("id"));
  if (!client) throw new RegistryError(404, "Client not found");
  const { secret } = await r.rotateCredential(client.type === "service" ? "service" : "app", client.id, c.get("email"));
  return c.html(page(`New client secret for ${client.id}`, c.get("email"), html`${secretBlock("Client secret", secret, client.type === "service" ? "SERVICE_CLIENT_SECRET" : "APP_CLIENT_SECRET", "")}<p>The previous secret stays valid for 24 hours.</p>`));
});

// ---------- Builders ----------
app.get("/builders", async (c) => {
  const builders = await reg(c).listBuilders();
  return c.html(page("Builders", c.get("email"), html`
<p class="muted">Builders and their agents use a builder key for Almanac write tools (sandbox apps, app registration). Sandbox apps get the customer persona and read scopes only, for ${SANDBOX_TTL_DAYS} days.</p>
<table><tr><th>ID</th><th>Name</th><th>Email</th><th>Status</th><th></th></tr>
${builders.map((b) => html`<tr><td><code>${b.id}</code></td><td>${b.name}</td><td>${b.email}</td><td>${b.status}</td><td><form class="inline" method="post" action="/builders/${b.id}/rotate"><button>Issue or rotate key</button></form> <a href="/credentials?subject=${b.id}">Keys</a></td></tr>`)}
</table>
<form method="post" action="/builders"><fieldset><legend>Add a builder</legend>
<label>Builder ID <input type="text" name="id" placeholder="jdoe" required pattern="[a-z][a-z0-9-]{1,40}"></label>
<label>Name <input type="text" name="name" required></label>
<label>Email <input type="email" name="email" required></label>
<button>Add builder and issue key</button></fieldset></form>`));
});
app.post("/builders", async (c) => {
  const f = await form(c);
  const id = f.get("id");
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(id)) throw new RegistryError(400, "Builder ID: lowercase letters, digits and dashes");
  const r = reg(c), actor = c.get("email");
  await r.createBuilder({ id, name: f.get("name"), email: f.get("email") }, actor);
  const { secret } = await r.issueCredential("builder", id, actor);
  return c.html(page(`Builder ${id} added`, actor, html`${secretBlock("Builder key", secret, "ALMANAC_BUILDER_KEY", "")}<p>For Claude Code, store it as a local environment variable, for example in your shell profile: <code>export ALMANAC_BUILDER_KEY=…</code></p><p><a href="/builders">Back</a></p>`));
});
app.post("/builders/:id/rotate", async (c) => {
  const id = c.req.param("id");
  if (!(await reg(c).getBuilder(id))) throw new RegistryError(404, "Builder not found");
  const { secret } = await reg(c).rotateCredential("builder", id, c.get("email"));
  return c.html(page(`New builder key for ${id}`, c.get("email"), html`${secretBlock("Builder key", secret, "ALMANAC_BUILDER_KEY", "")}<p>Any previous key stays valid for 24 hours.</p>`));
});

// ---------- Credentials and audit ----------
app.get("/credentials", async (c) => {
  const subject = c.req.query("subject");
  const creds = await reg(c).listCredentials(subject || undefined);
  const now = Date.now();
  return c.html(page(subject ? `Credentials for ${subject}` : "Credentials", c.get("email"), html`
<p class="muted">Only the first 8 characters and a SHA-256 hash are stored.</p>
<table><tr><th>Type</th><th>Subject</th><th>Prefix</th><th>Created</th><th>Expires</th><th>Last used</th><th>State</th><th></th></tr>
${creds.map((k) => {
  const state = k.revoked_at ? "revoked" : Date.parse(k.expires_at) <= now ? "expired" : "valid";
  return html`<tr><td>${k.type}</td><td><code>${k.subject_id}</code></td><td><code>${k.prefix}…</code></td><td>${k.created_at.slice(0, 16)}<br><span class="muted">${k.created_by}</span></td><td>${k.expires_at.slice(0, 16)}</td><td>${k.last_used_at?.slice(0, 16) ?? "never"}</td><td>${state}</td>
<td>${state === "valid" ? html`<form class="inline" method="post" action="/credentials/${k.id}/revoke"><button>Revoke</button></form>` : ""}</td></tr>`;
})}</table>`));
});
app.post("/credentials/:id/revoke", async (c) => {
  await reg(c).revokeCredential(c.req.param("id"), c.get("email"));
  return c.redirect("/credentials", 303);
});
app.get("/audit", async (c) => {
  const rows = await reg(c).listAudit(300);
  return c.html(page("Audit log", c.get("email"), html`<table><tr><th>When</th><th>Actor</th><th>Action</th><th>Subject</th><th>Details</th></tr>
${rows.map((r) => html`<tr><td>${r.at.slice(0, 19)}</td><td><code>${r.actor}</code></td><td>${r.action}</td><td>${r.subject ?? ""}</td><td><code>${r.details ?? ""}</code></td></tr>`)}</table>`));
});

// JSON admin API (same protection as the pages).
app.get("/api/clients", async (c) => c.json(await reg(c).listClients()));
app.get("/api/audit", async (c) => c.json(await reg(c).listAudit(500)));

export default app;
