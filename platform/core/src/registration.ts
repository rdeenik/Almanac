// Manifest validation (dry run) and registration of a service version.
import { Validator, type OutputUnit } from "@cfworker/json-schema";
import type { Registry, ServiceRow } from "./registry.js";
import type { ServiceStore, InterfaceRow } from "./service-store.js";
import { cmpVersion, type Frozen } from "./files.js";
import { FetchRefused, type SafeFetch } from "./safe-fetch.js";
import { loadDeclaredCatalogs, validatePayload } from "./payload.js";
import { catalogNeeds, compatibleRenderers, RENDERER, type Manifest } from "./resolve.js";

export interface ValidationReport {
  accepted: boolean;
  serviceId: string;
  version: string | null;
  errors: string[];
  warnings: string[];
  compatibleRenderers: string[];
  interfaces: { type: string; level: string; ok: boolean; descriptorUrl: string | null; summary: string }[];
  health: { ok: boolean; latencyMs: number | null; error: string | null } | null;
}

export interface RegistrationDeps {
  registry: Registry;
  store: ServiceStore;
  frozen: Frozen;
  fetch: SafeFetch;
  /** The issuer services must name (this registry's public URL). */
  issuer: string;
  development: boolean;
  /** The manifest JSON Schema with {{PLATFORM_URL}} substituted. */
  schema: object;
  aliases?: Record<string, string>;
}

/** Stable JSON for hashing: object keys sorted. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
export async function sha256Hex(text: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function schemaErrors(errs: OutputUnit[]): string[] {
  const structural = new Set(["allOf", "$ref", "anyOf", "oneOf", "properties", "items", "additionalProperties", "propertyNames"]);
  const leaves = errs.filter((e) => !structural.has(e.keyword));
  const extra = errs.filter((e) => e.keyword === "additionalProperties" || e.keyword === "false").map((e) => `${e.instanceLocation.replace(/^#/, "") || "/"}: ${e.error}`);
  const out = [...new Set([...leaves.map((e) => `${e.instanceLocation.replace(/^#/, "") || "/"}: ${e.error}`), ...extra])];
  return out.slice(0, 12).map((s) => `Manifest schema: ${s}`);
}

/** Every URL in a manifest, with where it appears. */
function manifestUrls(m: Manifest): { where: string; url: string }[] {
  const out: { where: string; url: string }[] = [{ where: "health", url: m.health }];
  const a = m.interfaces.a2ui;
  if (a) {
    out.push({ where: "interfaces.a2ui.endpoint", url: a.endpoint });
    a.surfaces.forEach((s, i) => s.examples.forEach((e, j) => out.push({ where: `interfaces.a2ui.surfaces[${i}].examples[${j}]`, url: e })));
  }
  if (m.interfaces.api) out.push({ where: "interfaces.api.openapi", url: m.interfaces.api.openapi });
  if (m.interfaces.mcp) out.push({ where: "interfaces.mcp.endpoint", url: m.interfaces.mcp.endpoint });
  if (m.interfaces.a2a) out.push({ where: "interfaces.a2a.agentCard", url: m.interfaces.a2a.agentCard });
  return out;
}

function hostOf(url: string) { try { return new URL(url).host.toLowerCase(); } catch { return null; } }

/** Fetch and parse JSON through the safe fetcher; problems become messages, not exceptions. */
async function getJson(f: SafeFetch, url: string): Promise<{ ok: true; json: any; ms: number } | { ok: false; error: string }> {
  try {
    const r = await f(url);
    if (!r.ok) return { ok: false, error: `${url} returned ${r.status}` };
    try { return { ok: true, json: JSON.parse(r.text), ms: r.ms }; } catch { return { ok: false, error: `${url} is not JSON` }; }
  } catch (e) {
    return { ok: false, error: e instanceof FetchRefused ? e.message : `${url} could not be fetched` };
  }
}

export interface Evaluation {
  report: ValidationReport;
  manifest: Manifest | null;
  canonical: string | null;
  sha256: string | null;
  interfaceRows: Omit<InterfaceRow, "service_id" | "version" | "last_checked">[];
}

/**
 * Runs every registration check except the version-ordering rules, which need the stored versions
 * (see registerVersion). Used directly by POST /api/v1/validate/manifest (dry run).
 */
export async function evaluateManifest(serviceId: string, input: { manifestUrl?: string; manifest?: unknown }, d: RegistrationDeps): Promise<Evaluation> {
  const report: ValidationReport = { accepted: false, serviceId, version: null, errors: [], warnings: [], compatibleRenderers: [], interfaces: [], health: null };
  const done = (manifest: Manifest | null = null, canonical: string | null = null, sha: string | null = null, rows: Evaluation["interfaceRows"] = []): Evaluation => {
    report.accepted = report.errors.length === 0;
    return { report, manifest, canonical, sha256: sha, interfaceRows: rows };
  };

  const service = await d.registry.getService(serviceId);
  if (!service) { report.errors.push(`Service ${serviceId} is not registered in Almanac. An admin creates it first.`); return done(); }
  if (service.status !== "active") { report.errors.push(`Service ${serviceId} is suspended.`); return done(); }
  const allowedHost = service.allowed_host;
  const onHost = (url: string) => hostOf(url) === allowedHost;

  // ---- fetch the manifest ----
  let raw: unknown = input.manifest;
  if (input.manifestUrl) {
    if (!onHost(input.manifestUrl)) { report.errors.push(`manifestUrl must be on ${serviceId}'s allowed host ${allowedHost} (got ${hostOf(input.manifestUrl) ?? "an invalid URL"})`); return done(); }
    const got = await getJson(d.fetch, input.manifestUrl);
    if (!got.ok) { report.errors.push(`Manifest: ${got.error}`); return done(); }
    raw = got.json;
  }
  if (!raw || typeof raw !== "object") { report.errors.push("Send { manifestUrl } or { manifest }"); return done(); }

  // ---- schema ----
  const v = new Validator(d.schema as never, "2020-12", false);
  const sr = v.validate(raw);
  if (!sr.valid) { report.errors.push(...schemaErrors(sr.errors)); return done(); }
  const m = raw as Manifest;
  report.version = m.version;

  // ---- identity, scopes, auth ----
  if (m.id !== serviceId) report.errors.push(`Manifest id ${m.id} does not match ${serviceId}. A registration key registers only its own service.`);
  const prefix = serviceId.split(".")[1];
  for (const s of Object.keys(m.auth.scopes)) if (!s.startsWith(`${prefix}:`)) report.errors.push(`Scope ${s} must use the service's own prefix "${prefix}:"`);
  const issuer = d.issuer.replace(/\/$/, "");
  if (m.auth.issuer.replace(/\/$/, "") !== issuer) report.errors.push(`auth.issuer must be ${issuer} (got ${m.auth.issuer})`);
  if (m.auth.tokenEndpoint !== `${issuer}/oauth/token`) report.errors.push(`auth.tokenEndpoint must be ${issuer}/oauth/token`);

  // ---- every URL on the allowed host ----
  for (const { where, url } of manifestUrls(m)) {
    if (!onHost(url)) report.errors.push(`${where} (${url}) is not on the allowed host ${allowedHost}`);
    else if (url.startsWith("http://") && !d.development) report.errors.push(`${where} must be HTTPS`);
  }

  // ---- a2ui ----
  const rows: Evaluation["interfaceRows"] = [];
  const a = m.interfaces.a2ui;
  if (a) {
    const ifaceErrors: string[] = [];
    const scopeNames = new Set(Object.keys(m.auth.scopes));
    for (const [action, scope] of Object.entries(a.actions)) {
      if (!action.startsWith(`${prefix}.`)) ifaceErrors.push(`Action ${action} must start with "${prefix}."`);
      if (!scopeNames.has(scope)) ifaceErrors.push(`Action ${action} needs scope ${scope}, which auth.scopes does not declare`);
    }
    a.surfaces.forEach((s) => s.scopes.forEach((sc) => { if (!scopeNames.has(sc)) ifaceErrors.push(`Surface ${s.id} lists scope ${sc}, which auth.scopes does not declare`); }));
    // Catalogs: each must exist at the minimum version. Examples are validated against exactly the minimum
    // versions, so they render with the oldest renderer the service claims to support.
    const refs = a.catalogs.map((c) => ({ id: c.id, version: c.minVersion }));
    const { docs, errors: catErrors } = await loadDeclaredCatalogs(d.frozen, refs, d.aliases);
    ifaceErrors.push(...catErrors.map((e) => `Catalog: ${e}`));
    if (!catErrors.length) {
      for (const s of a.surfaces) for (const url of s.examples) {
        if (!onHost(url)) continue;
        const got = await getJson(d.fetch, url);
        if (!got.ok) { ifaceErrors.push(`Example ${url}: ${got.error}`); continue; }
        const r = validatePayload(got.json?.messages, docs, d.aliases);
        for (const e of r.errors) ifaceErrors.push(`Example ${url.split("/").pop()} message ${e.message}${e.path}: ${e.error}`);
        for (const w of r.warnings) report.warnings.push(`Example ${url.split("/").pop()}: ${w.error}`);
      }
    }
    report.errors.push(...ifaceErrors);
    const rIndex = await d.frozen.packageIndex(RENDERER);
    report.compatibleRenderers = compatibleRenderers(rIndex, catalogNeeds(m, d.aliases));
    if (!catErrors.length && !report.compatibleRenderers.length) report.warnings.push("No published @purplestar/a2ui-react version covers these catalogs yet. Apps can't render this service until one is released.");
    const examples = a.surfaces.reduce((n, s) => n + s.examples.length, 0);
    rows.push({ type: "a2ui", descriptor_url: a.endpoint, level: "validated", ok: ifaceErrors.length ? 0 : 1,
      descriptor: JSON.stringify({ catalogs: a.catalogs, surfaces: a.surfaces.map((s) => ({ id: s.id, summary: s.summary, scopes: s.scopes, outcomes: s.outcomes ?? [] })), actions: a.actions }) });
    report.interfaces.push({ type: "a2ui", level: "validated", ok: !ifaceErrors.length, descriptorUrl: a.endpoint, summary: `${a.surfaces.length} surface(s), ${Object.keys(a.actions).length} action(s), ${examples} example(s) validated` });
  }

  // ---- api (documented): fetch and parse the OpenAPI document ----
  if (m.interfaces.api) {
    const url = m.interfaces.api.openapi;
    const got = onHost(url) ? await getJson(d.fetch, url) : { ok: false as const, error: "not on the allowed host" };
    let ops: { method: string; path: string; operationId?: string; summary?: string; description?: string; scopes?: string[] }[] = [];
    let title = "", ver = "", problem = "";
    if (!got.ok) problem = got.error;
    else if (!/^3\./.test(String(got.json?.openapi ?? ""))) problem = `${url} is not an OpenAPI 3.x document`;
    else {
      title = String(got.json.info?.title ?? ""); ver = String(got.json.info?.version ?? "");
      for (const [path, item] of Object.entries<any>(got.json.paths ?? {})) for (const method of ["get", "post", "put", "patch", "delete"]) {
        const op = item?.[method];
        if (op) ops.push({ method: method.toUpperCase(), path, operationId: op.operationId, summary: op.summary, description: op.description, scopes: (op.security ?? []).flatMap((s: Record<string, string[]>) => Object.values(s).flat()) });
      }
      ops = ops.slice(0, 200);
    }
    if (problem) report.warnings.push(`api: ${problem}`);
    rows.push({ type: "api", descriptor_url: url, level: "documented", ok: problem ? 0 : 1, descriptor: problem ? JSON.stringify({ error: problem }) : JSON.stringify({ title, version: ver, operations: ops }) });
    report.interfaces.push({ type: "api", level: "documented", ok: !problem, descriptorUrl: url, summary: problem || `${ops.length} operation(s) indexed` });
  }

  // ---- mcp (listed): store; call tools/list only if the server answers without credentials ----
  if (m.interfaces.mcp) {
    const { endpoint, transport, tools = [] } = m.interfaces.mcp;
    let listed: { name: string; description?: string }[] = tools.map((name) => ({ name }));
    let note = "tools from the manifest";
    if (onHost(endpoint)) {
      try {
        const r = await d.fetch(endpoint, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
        if (r.status === 401 || r.status === 403) note = "server needs credentials; tools from the manifest";
        else if (r.ok) {
          const text = r.text.includes("data:") ? r.text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("") : r.text;
          const j = JSON.parse(text);
          if (Array.isArray(j?.result?.tools)) { listed = j.result.tools.map((t: any) => ({ name: String(t.name), description: t.description ? String(t.description).slice(0, 300) : undefined })); note = "tools from tools/list"; }
        }
      } catch { /* listed level: problems are not errors */ }
    }
    rows.push({ type: "mcp", descriptor_url: endpoint, level: "listed", ok: 1, descriptor: JSON.stringify({ transport, tools: listed, source: note }) });
    report.interfaces.push({ type: "mcp", level: "listed", ok: true, descriptorUrl: endpoint, summary: `${listed.length} tool(s), ${note}` });
  }

  // ---- a2a (listed): fetch the agent card and show its skills ----
  if (m.interfaces.a2a) {
    const url = m.interfaces.a2a.agentCard;
    const got = onHost(url) ? await getJson(d.fetch, url) : { ok: false as const, error: "not on the allowed host" };
    const skills = got.ok && Array.isArray(got.json?.skills) ? got.json.skills.slice(0, 100).map((s: any) => ({ id: String(s.id ?? ""), name: String(s.name ?? s.id ?? ""), description: s.description ? String(s.description).slice(0, 300) : undefined })) : [];
    if (!got.ok) report.warnings.push(`a2a: ${got.error}`);
    rows.push({ type: "a2a", descriptor_url: url, level: "listed", ok: got.ok ? 1 : 0, descriptor: JSON.stringify(got.ok ? { name: got.json?.name, skills } : { error: got.error }) });
    report.interfaces.push({ type: "a2a", level: "listed", ok: got.ok, descriptorUrl: url, summary: got.ok ? `${skills.length} skill(s)` : got.error });
  }

  // ---- health ----
  if (onHost(m.health)) {
    try {
      const r = await d.fetch(m.health);
      report.health = { ok: r.ok, latencyMs: r.ms, error: r.ok ? null : `returned ${r.status}` };
    } catch (e) { report.health = { ok: false, latencyMs: null, error: e instanceof FetchRefused ? e.message : "unreachable" }; }
    if (!report.health.ok) report.errors.push(`Health URL ${m.health} does not respond OK (${report.health.error})`);
  }

  const canonical = stableStringify(m);
  return done(m, canonical, await sha256Hex(canonical), rows);
}

export type RegisterResult = { status: 200 | 201 | 409 | 422; report: ValidationReport; idempotent?: boolean };

/** POST /api/v1/services/:id/versions. The caller has already checked the registration key matches :id. */
export async function registerVersion(service: ServiceRow, manifestUrl: string, d: RegistrationDeps, actor: string): Promise<RegisterResult> {
  const ev = await evaluateManifest(service.id, { manifestUrl }, d);
  const { report } = ev;
  if (!ev.manifest || !ev.sha256 || !ev.canonical) {
    await d.registry.audit(actor, "service.register.rejected", service.id, { errors: report.errors.slice(0, 5) });
    return { status: 422, report };
  }
  const m = ev.manifest;

  // Same version already stored: identical content is idempotent, anything else is refused.
  const existing = await d.store.version(service.id, m.version);
  if (existing) {
    if (existing.manifest_sha256 === ev.sha256) return { status: 200, report: JSON.parse(existing.validation_report), idempotent: true };
    report.accepted = false;
    report.errors.unshift(`${service.id} ${m.version} is already registered with different content. Registered versions never change: bump the version.`);
    await d.registry.audit(actor, "service.register.rejected", service.id, { version: m.version, reason: "changed content" });
    return { status: 409, report };
  }

  // Version order: higher than the latest active, unless it patches an older line.
  const versions = await d.store.versions(service.id);
  const latest = versions.find((v) => v.status === "active");
  if (latest && cmpVersion(m.version, latest.version) <= 0) {
    const line = m.version.split(".").slice(0, 2).join(".");
    const sameLine = versions.filter((v) => v.version.split(".").slice(0, 2).join(".") === line);
    const okPatch = m.patchToOlderLine === true && sameLine.length > 0 && sameLine.every((v) => cmpVersion(m.version, v.version) > 0);
    if (!okPatch) {
      report.errors.unshift(`${m.version} is not higher than the latest active version ${latest.version}.` + (m.patchToOlderLine ? ` As a patch to an older line it must be higher than every ${line}.x version.` : " Set patchToOlderLine: true for a patch to an older line."));
    }
  }
  report.accepted = report.errors.length === 0;
  if (!report.accepted) {
    await d.registry.audit(actor, "service.register.rejected", service.id, { version: m.version, errors: report.errors.slice(0, 5) });
    return { status: 422, report };
  }

  await d.store.insertVersion({ service_id: service.id, version: m.version, manifest: ev.canonical, manifest_sha256: ev.sha256, status: m.deprecated ? "deprecated" : "active", replacement: m.replacement ?? null, validation_report: JSON.stringify(report) });
  await d.store.replaceInterfaces(service.id, m.version, ev.interfaceRows);
  if (report.health) await d.store.recordHealth({ service_id: service.id, version: m.version, ok: report.health.ok ? 1 : 0, latency_ms: report.health.latencyMs, error: report.health.error });
  await d.registry.audit(actor, "service.register", service.id, { version: m.version, warnings: report.warnings.length });
  return { status: 201, report };
}
