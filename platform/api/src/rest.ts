// REST API /api/v1. Reads need no credential (illustrative data only; reads go behind SSO before real data).
import { Hono, type Context } from "hono";
import { parseBearer } from "@purplestar/auth";
import {
  Registry, ServiceStore, d1Sql, assetsFileSource, substitute, createSafeFetch, parseBindingMap,
  evaluateManifest, registerVersion, resolve, validateApp, listServices, capabilitiesOf, loadDeclaredCatalogs, validatePayload, parseCatalogRef,
  verifyBuilder, createSandboxApp, deleteSandboxApp, setAppDependencies, mayManageApp, RegistryError,
  type RegistrationDeps, type Manifest,
} from "@almanac/core";
import { verifyOwnToken } from "./keys.js";
import type { Env } from "./env.js";
import { frozenFor } from "./files-routes.js";
import { rateLimit, clientIp } from "./middleware.js";

type H = { Bindings: Env };
export const rest = new Hono<H>();
const base = (env: Env) => env.PLATFORM_URL.replace(/\/$/, "");
const SERVICE_ID = /^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+$/;
const HEALTH_STALE_MS = 5 * 60_000;

export function depsFor(env: Env): RegistrationDeps & { store: ServiceStore } {
  const sql = d1Sql(env.DB);
  const development = env.ENVIRONMENT === "development";
  return {
    registry: new Registry(sql),
    store: new ServiceStore(sql),
    frozen: frozenFor(env),
    fetch: createSafeFetch({ bindings: parseBindingMap(env.SERVICE_BINDINGS, env as unknown as Record<string, unknown>), development }),
    issuer: base(env),
    development,
    schema: {},
  };
}
async function withSchema(env: Env, d: RegistrationDeps) {
  const t = await assetsFileSource(env.ASSETS).text("schemas/service-manifest.schema.json");
  if (!t) throw new Error("manifest schema missing from assets");
  d.schema = JSON.parse(substitute(t, base(env)));
  return d;
}
async function body<T>(c: Context<H>): Promise<T | null> {
  try { return (await c.req.json()) as T; } catch { return null; }
}
const bad = (c: Context<H>, message: string, status: 400 | 404 = 400) => c.json({ error: status === 404 ? "not_found" : "invalid_request", message }, status);

// ---- services ----
rest.get("/services", async (c) => {
  const d = depsFor(c.env);
  const q = c.req.query();
  const services = await listServices(d.registry, d.store, { q: q.q, persona: q.persona, interface: q.interface, catalog: q.catalog });
  return c.json({ services, query: { q: q.q ?? null, persona: q.persona ?? null, interface: q.interface ?? null, catalog: q.catalog ?? null } });
});

async function serviceDetail(c: Context<H>, id: string, version?: string) {
  if (!SERVICE_ID.test(id) || (version && !VERSION.test(version))) return bad(c, "Invalid service ID or version", 404);
  const d = depsFor(c.env);
  const svc = await d.registry.getService(id);
  if (!svc) return bad(c, `No service ${id}`, 404);
  const versions = await d.store.versions(id);
  const row = version ? versions.find((v) => v.version === version) : versions.find((v) => v.status === "active") ?? versions[0];
  if (version && !row) return bad(c, `${id} has no version ${version}`, 404);
  let health = await d.store.latestHealth(id);
  const m = row ? (JSON.parse(row.manifest) as Manifest) : null;
  // Refresh stale health in the background (no Cron Trigger in this prototype).
  if (m && (!health || Date.now() - Date.parse(health.checked_at) > HEALTH_STALE_MS)) {
    c.executionCtx.waitUntil((async () => {
      try { const r = await d.fetch(m.health); await d.store.recordHealth({ service_id: id, version: row!.version, ok: r.ok ? 1 : 0, latency_ms: r.ms, error: r.ok ? null : `returned ${r.status}` }); }
      catch (e) { await d.store.recordHealth({ service_id: id, version: row!.version, ok: 0, latency_ms: null, error: e instanceof Error ? e.message.slice(0, 200) : "unreachable" }); }
    })());
  }
  const ifaces = row ? await d.store.interfaces(id, row.version) : [];
  const consumers = await d.store.consumers(id);
  return c.json({
    id, name: svc.name, owner: { team: svc.owner_team, contact: svc.contact_email }, status: svc.status, allowedHost: svc.allowed_host,
    version: row?.version ?? null, versionStatus: row?.status ?? null, replacement: row?.replacement ?? null, registeredAt: row?.registered_at ?? null,
    manifest: m,
    interfaces: ifaces.map((i) => ({ type: i.type, level: i.level, ok: !!i.ok, descriptorUrl: i.descriptor_url, lastChecked: i.last_checked, descriptor: i.descriptor ? JSON.parse(i.descriptor) : null })),
    capabilities: m ? capabilitiesOf(m, ifaces) : [],
    validationReport: row ? JSON.parse(row.validation_report) : null,
    versions: versions.map((v) => ({ version: v.version, status: v.status, replacement: v.replacement, registeredAt: v.registered_at })),
    health: health ? { ok: !!health.ok, checkedAt: health.checked_at, latencyMs: health.latency_ms, error: health.error } : null,
    consumers: consumers.map((x) => ({ appId: x.app_id, range: x.service_version_range, renderer: x.renderer_version, tokens: x.tokens_version, theme: x.theme, updatedAt: x.updated_at })),
  });
}
rest.get("/services/:id", (c) => serviceDetail(c, c.req.param("id")));
rest.get("/services/:id/versions/:version", (c) => serviceDetail(c, c.req.param("id"), c.req.param("version")));

// ---- catalogs ----
rest.get("/catalogs", async (c) => {
  const frozen = frozenFor(c.env);
  const all = await frozen.catalogs();
  const groups = new Map<string, typeof all>();
  for (const x of all) groups.set(`${x.name}/v${x.major}`, [...(groups.get(`${x.name}/v${x.major}`) ?? []), x]);
  const out = [];
  for (const [key, list] of groups) {
    const [name, v] = key.split("/");
    const latest = await frozen.latestMinor(name, Number(v.slice(1)));
    const doc = await frozen.catalog(name, Number(v.slice(1)));
    out.push({ id: doc?.catalogId, name, major: Number(v.slice(1)), latest: latest?.version, versions: list.map((x) => ({ version: x.version, url: `${base(c.env)}/a2ui/catalogs/${name}/${v}/${x.version}/catalog.json`, frozenAt: x.frozenAt })), title: doc?.title, components: Object.keys(doc?.components ?? {}) });
  }
  return c.json({ catalogs: out });
});
rest.get("/catalogs/:name", async (c) => {
  const name = c.req.param("name");
  const frozen = frozenFor(c.env);
  const list = (await frozen.catalogs()).filter((x) => x.name === name);
  if (!list.length) return bad(c, `No catalog ${name}`, 404);
  const majors = [...new Set(list.map((x) => x.major))].sort((a, b) => b - a);
  const out = [];
  for (const major of majors) {
    const doc = (await frozen.catalog(name, major))!;
    const versions = list.filter((x) => x.major === major).map((x) => x.version);
    out.push({
      id: doc.catalogId, major, latest: doc.metadata?.extensions?.purplestar?.version, versions, instructions: doc.instructions,
      components: Object.entries(doc.components).map(([cname, def]) => {
        const props = Object.assign({}, ...(def.allOf ?? []).map((p) => p.properties ?? {})) as Record<string, { description?: string; $ref?: string; type?: string; enum?: unknown[] }>;
        const required = (def.allOf ?? []).flatMap((p) => p.required ?? []);
        return {
          name: cname, description: def.description, instructions: def.metadata?.extensions?.purplestar?.instructions, since: def.metadata?.extensions?.purplestar?.since ?? null,
          props: Object.entries(props).filter(([p]) => p !== "component").map(([p, s]) => ({ name: p, required: required.includes(p), type: s.$ref ? s.$ref.split("/").pop() : s.type ?? (s.enum ? "enum" : "any"), enum: s.enum, description: s.description })),
          checkable: (def.allOf ?? []).some((p) => (p as { $ref?: string }).$ref?.endsWith("/Checkable")),
        };
      }),
    });
  }
  return c.json({ name, majors: out });
});

rest.get("/packages", async (c) => {
  const frozen = frozenFor(c.env);
  const out = [];
  for (const p of await frozen.packageNames()) { const idx = await frozen.packageIndex(p.short); if (idx) out.push({ short: p.short, ...idx }); }
  return c.json({ packages: out });
});

// ---- resolve and validation ----
const writeLimit = rateLimit((e) => e.RL_WRITE, (r) => `w:${clientIp(r)}`);

rest.post("/resolve", writeLimit, async (c) => {
  const b = await body<{ services?: { id: string; version?: string }[]; theme?: string }>(c);
  if (!b || !Array.isArray(b.services)) return bad(c, 'Send { "services": [{ "id": "sales.quote" }], "theme": "classic" }');
  const d = depsFor(c.env);
  const r = await resolve({ services: b.services.slice(0, 20), theme: b.theme }, { store: d.store, frozen: d.frozen, linkBase: base(c.env) });
  return c.json(r, r.ok ? 200 : r.error === "conflict" ? 409 : r.error === "not_found" ? 404 : 400);
});

rest.post("/validate/payload", writeLimit, async (c) => {
  const b = await body<{ catalogs?: string[]; messages?: unknown }>(c);
  if (!b || !Array.isArray(b.catalogs) || !b.catalogs.length) return bad(c, 'Send { "catalogs": ["<catalogId>@<version>"], "messages": [...] }');
  const refs = b.catalogs.map((x) => ({ raw: x, ref: typeof x === "string" ? parseCatalogRef(x) : null }));
  const badRefs = refs.filter((r) => !r.ref).map((r) => `${r.raw} is not "<catalogId>@<major.minor>"`);
  const { docs, errors } = await loadDeclaredCatalogs(frozenFor(c.env), refs.flatMap((r) => (r.ref ? [r.ref] : [])));
  if (badRefs.length || errors.length) return c.json({ ok: false, errors: [...badRefs, ...errors].map((error) => ({ message: -1, path: "/catalogs", error })), warnings: [] }, 422);
  const r = validatePayload(b.messages, docs);
  return c.json({ ...r, catalogs: refs.map((x) => x.ref) }, r.ok ? 200 : 422);
});

rest.post("/validate/manifest", writeLimit, async (c) => {
  const b = await body<{ manifestUrl?: string; manifest?: { id?: string } }>(c);
  const id = b?.manifest?.id ?? (b?.manifestUrl ? await idFromUrl(c.env, b.manifestUrl) : undefined);
  if (!b || !id) return bad(c, 'Send { "manifest": { ... } } or { "manifestUrl": "https://<your host>/.well-known/service-manifest.json" }');
  const d = await withSchema(c.env, depsFor(c.env));
  const ev = await evaluateManifest(id, { manifestUrl: b.manifestUrl, manifest: b.manifest }, d);
  // Version ordering is checked too, without storing anything.
  if (ev.manifest) {
    const existing = await d.store.version(id, ev.manifest.version);
    if (existing && existing.manifest_sha256 !== ev.sha256) ev.report.errors.unshift(`${id} ${ev.manifest.version} is already registered with different content. Bump the version.`);
    if (existing && existing.manifest_sha256 === ev.sha256) ev.report.warnings.unshift(`${id} ${ev.manifest.version} is already registered with this exact content; registering again is a no-op.`);
    ev.report.accepted = ev.report.errors.length === 0;
  }
  return c.json({ dryRun: true, ...ev.report }, ev.report.accepted ? 200 : 422);
});
async function idFromUrl(env: Env, url: string) {
  // A manifest URL identifies its service by host.
  const host = (() => { try { return new URL(url).host.toLowerCase(); } catch { return null; } })();
  if (!host) return undefined;
  return (await depsFor(env).registry.listServices()).find((s) => s.allowed_host === host)?.id;
}

rest.post("/validate/app", writeLimit, async (c) => {
  const b = await body<{ renderer?: string; tokens?: string; theme?: string; services?: { id: string; version?: string }[] }>(c);
  if (!b?.renderer || !Array.isArray(b.services)) return bad(c, 'Send { "renderer": "1.0.0", "tokens": "1.0.0", "theme": "classic", "services": [{ "id": "sales.quote" }] }');
  const d = depsFor(c.env);
  const r = await validateApp({ renderer: b.renderer, tokens: b.tokens, theme: b.theme, services: b.services.slice(0, 20) }, { store: d.store, frozen: d.frozen, linkBase: base(c.env) });
  return c.json(r, r.ok ? 200 : 422);
});

// ---- registration (service registration key) ----
rest.post("/services/:id/versions", writeLimit, async (c) => {
  const id = c.req.param("id");
  const secret = parseBearer(c.req.header("authorization"));
  const d = await withSchema(c.env, depsFor(c.env));
  const cred = secret ? await d.registry.verifyCredential(secret, ["service_registration"], id) : null;
  // Same answer for a missing key, a wrong key and another service's key.
  if (!cred) return c.json({ error: "unauthorized", message: `A valid registration key for ${id} is required` }, 401, { "www-authenticate": 'Bearer realm="almanac"' });
  const svc = await d.registry.getService(id);
  if (!svc || svc.status !== "active") return c.json({ error: "forbidden", message: `Service ${id} is not active` }, 403);
  const b = await body<{ manifestUrl?: string }>(c);
  if (!b?.manifestUrl) return bad(c, 'Send { "manifestUrl": "https://<allowed host>/.well-known/service-manifest.json" }');
  const r = await registerVersion(svc, b.manifestUrl, d, cred.prefix);
  return c.json(r.report, r.status);
});

rest.patch("/services/:id/versions/:version", writeLimit, async (c) => {
  const id = c.req.param("id"), version = c.req.param("version");
  const secret = parseBearer(c.req.header("authorization"));
  const d = depsFor(c.env);
  const cred = secret ? await d.registry.verifyCredential(secret, ["service_registration"], id) : null;
  if (!cred) return c.json({ error: "unauthorized", message: `A valid registration key for ${id} is required` }, 401, { "www-authenticate": 'Bearer realm="almanac"' });
  const b = await body<{ status?: string; replacement?: string }>(c);
  if (!b || b.status !== "deprecated" || Object.keys(b).some((k) => k !== "status" && k !== "replacement")) return bad(c, 'Only { "status": "deprecated", "replacement": "<version>" } is accepted');
  const r = await d.store.deprecate(id, version, b.replacement ?? null);
  if (!r.changes) return bad(c, `${id} ${version} is not an active version`, 404);
  await d.registry.audit(cred.prefix, "service.deprecate", id, { version, replacement: b.replacement ?? null });
  return c.json({ id, version, status: "deprecated", replacement: b.replacement ?? null });
});

// ---- builder self-service ----
const unauthorized = (c: Context<H>, what: string) => c.json({ error: "unauthorized", message: `${what} is required` }, 401, { "www-authenticate": 'Bearer realm="almanac"' });
const registryError = (c: Context<H>, e: unknown) => {
  if (e instanceof RegistryError) return c.json({ error: e.status === 404 ? "not_found" : e.status === 429 ? "limit_reached" : "invalid_request", message: e.message }, e.status);
  throw e;
};

rest.post("/sandbox-apps", writeLimit, async (c) => {
  const d = depsFor(c.env);
  const builder = await verifyBuilder(d.registry, parseBearer(c.req.header("authorization")));
  if (!builder) return unauthorized(c, "A builder key (Authorization: Bearer bld_...)");
  const b = await body<{ name?: string; services?: string[] }>(c);
  try {
    const app = await createSandboxApp(d.registry, d.store, builder.builderId, { name: String(b?.name ?? ""), services: Array.isArray(b?.services) ? b!.services : [] });
    // The secret appears in this response once. It is never logged.
    return c.json({ ...app, tokenEndpoint: `${base(c.env)}/oauth/token`, store: ["npx wrangler secret put APP_CLIENT_ID", "npx wrangler secret put APP_CLIENT_SECRET"] }, 201, { "cache-control": "no-store" });
  } catch (e) { return registryError(c, e); }
});

rest.delete("/sandbox-apps/:id", writeLimit, async (c) => {
  const d = depsFor(c.env);
  const builder = await verifyBuilder(d.registry, parseBearer(c.req.header("authorization")));
  if (!builder) return unauthorized(c, "A builder key (Authorization: Bearer bld_...)");
  try { return c.json(await deleteSandboxApp(d.registry, builder.builderId, c.req.param("id"))); } catch (e) { return registryError(c, e); }
});

rest.put("/apps/:id/dependencies", writeLimit, async (c) => {
  const appId = c.req.param("id");
  const d = depsFor(c.env);
  const secret = parseBearer(c.req.header("authorization"));
  // Either the app's own access token, or the builder key that created the app.
  let who: { appSub?: string; builderId?: string } = {};
  if (secret?.startsWith("bld_")) { const b = await verifyBuilder(d.registry, secret); if (b) who = { builderId: b.builderId }; }
  else if (secret) {
    const t = await verifyOwnToken(c.env, secret);
    if (t) who = { appSub: t.sub };
  }
  if (!who.appSub && !who.builderId) return unauthorized(c, "The app's access token or the builder key that created it");
  if (!(await mayManageApp(d.registry, appId, who))) return c.json({ error: "forbidden", message: `You can't change ${appId}'s dependencies` }, 403);
  const b = await body<{ services?: { id: string; range?: string }[]; renderer?: string; tokens?: string; theme?: string }>(c);
  try {
    return c.json(await setAppDependencies(d.registry, d.store, appId, { services: b?.services ?? [], renderer: b?.renderer, tokens: b?.tokens, theme: b?.theme }, who.builderId ? `builder:${who.builderId}` : who.appSub!));
  } catch (e) { return registryError(c, e); }
});

rest.all("*", (c) => c.json({ error: "not_found", message: "Unknown API route. See the skills for the REST API." }, 404));
