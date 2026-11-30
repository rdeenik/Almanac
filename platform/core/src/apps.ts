// Builder self-service: sandbox apps and app dependencies.
import type { Registry, Credential } from "./registry.js";
import { RegistryError, SANDBOX_TTL_DAYS } from "./registry.js";
import type { ServiceStore } from "./service-store.js";
import type { Manifest } from "./resolve.js";
import { cmpVersion, satisfies } from "./files.js";
import { THEME_NAMES } from "@purplestar/contracts";

export const MAX_SANDBOX_APPS_PER_BUILDER = 10;
export const builderActor = (builderId: string) => `builder:${builderId}`;

/** A builder key (bld_...) → the builder, if the key and the builder are both active. */
export async function verifyBuilder(registry: Registry, secret: string | null | undefined): Promise<{ builderId: string; credential: Credential } | null> {
  if (!secret || !secret.startsWith("bld_")) return null;
  const cred = await registry.verifyCredential(secret, ["builder"]);
  if (!cred) return null;
  const b = await registry.getBuilder(cred.subject_id);
  if (!b || b.status !== "active") return null;
  return { builderId: b.id, credential: cred };
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "app";

export interface SandboxApp {
  clientId: string; clientSecret: string; persona: "customer"; scopes: string[]; audiences: string[]; expiresAt: string;
  sandbox: true; skipped: { service: string; reason: string }[];
}

/**
 * POST /api/v1/sandbox-apps and MCP create_sandbox_app.
 * Persona customer, read scopes only, audience limited to services that allow sandbox clients, 14-day secret.
 */
export async function createSandboxApp(registry: Registry, store: ServiceStore, builderId: string, input: { name: string; services: string[] }): Promise<SandboxApp> {
  const name = String(input.name ?? "").trim();
  if (!name || name.length > 60) throw new RegistryError(400, "Give the app a name (1 to 60 characters)");
  const services = [...new Set((input.services ?? []).map(String))].slice(0, 10);
  if (!services.length) throw new RegistryError(400, "List the services the app uses, for example [\"sales.quote\"]");

  const mine = (await registry.listClients()).filter((c) => c.sandbox && c.created_by === builderActor(builderId) && c.status === "active");
  if (mine.length >= MAX_SANDBOX_APPS_PER_BUILDER) throw new RegistryError(429, `You have ${mine.length} sandbox apps, the limit is ${MAX_SANDBOX_APPS_PER_BUILDER}. Delete old ones with delete_sandbox_app, or ask an admin.`);

  const scopes: string[] = [], audiences: string[] = [], skipped: SandboxApp["skipped"] = [];
  for (const id of services) {
    const row = await store.latestActive(id);
    if (!row) { skipped.push({ service: id, reason: "not registered" }); continue; }
    const m = JSON.parse(row.manifest) as Manifest;
    if (!m.auth.allowSandboxClients) { skipped.push({ service: id, reason: "does not allow sandbox clients" }); continue; }
    if (!m.personas.includes("customer")) { skipped.push({ service: id, reason: "does not serve the customer persona" }); continue; }
    const read = Object.keys(m.auth.scopes).filter((s) => s.endsWith(":read"));
    if (!read.length) { skipped.push({ service: id, reason: "has no read scopes" }); continue; }
    scopes.push(...read);
    audiences.push(id);
  }
  if (!audiences.length) throw new RegistryError(400, `None of the services can be used by a sandbox app: ${skipped.map((s) => `${s.service} ${s.reason}`).join("; ")}`);

  let clientId = `sandbox.${slug(name)}`;
  if (await registry.getClient(clientId)) clientId = `${clientId.slice(0, 48)}-${crypto.randomUUID().slice(0, 4)}`;
  const actor = builderActor(builderId);
  await registry.createClient({ id: clientId, type: "app", name, persona: "customer", scopes, audiences, sandbox: true, created_by: actor }, actor);
  const { secret, credential } = await registry.issueCredential("app", clientId, actor, SANDBOX_TTL_DAYS);
  return { clientId, clientSecret: secret, persona: "customer", scopes, audiences, expiresAt: credential.expires_at, sandbox: true, skipped };
}

/** A builder deletes one of their own sandbox apps (MCP delete_sandbox_app, DELETE /api/v1/sandbox-apps/:id). */
export async function deleteSandboxApp(registry: Registry, builderId: string, clientId: string) {
  const c = await registry.getClient(clientId);
  if (!c || !c.sandbox || c.created_by !== builderActor(builderId)) throw new RegistryError(404, `No sandbox app ${clientId} created with your builder key`);
  await registry.deleteClient(clientId, builderActor(builderId));
  return { deleted: clientId };
}

export interface DependencyInput { services: { id: string; range?: string }[]; renderer?: string; tokens?: string; theme?: string }

/** PUT /api/v1/apps/:id/dependencies and MCP register_app. */
export async function setAppDependencies(registry: Registry, store: ServiceStore, appId: string, input: DependencyInput, actor: string) {
  const app = await registry.getClient(appId);
  if (!app || app.type !== "app") throw new RegistryError(404, `No app ${appId}`);
  if (!Array.isArray(input.services) || !input.services.length) throw new RegistryError(400, "List the services the app depends on: { services: [{ id, range }] }");
  if (input.theme && !(THEME_NAMES as readonly string[]).includes(input.theme)) throw new RegistryError(400, `Unknown theme ${input.theme}`);
  const rows = [];
  const warnings: string[] = [];
  for (const s of input.services.slice(0, 20)) {
    const range = s.range ?? "*";
    const versions = (await store.versions(s.id)).filter((v) => v.status !== "rejected");
    if (!versions.length) throw new RegistryError(400, `${s.id} is not registered`);
    const match = versions.filter((v) => satisfies(v.version, range)).sort((a, b) => cmpVersion(b.version, a.version))[0];
    if (!match) throw new RegistryError(400, `No registered ${s.id} version satisfies ${range}`);
    if (match.status === "deprecated") warnings.push(`${s.id} ${match.version} is deprecated${match.replacement ? `; move to ${match.replacement}` : ""}`);
    if (!app.audiences.includes(s.id)) warnings.push(`${appId} has no access to ${s.id} (not in its token audience). Ask an admin, or create a sandbox app that includes it.`);
    rows.push({ service_id: s.id, service_version_range: range, renderer_version: input.renderer ?? null, tokens_version: input.tokens ?? null, theme: input.theme ?? null });
  }
  await store.setDependencies(appId, rows);
  await registry.audit(actor, "app.dependencies", appId, { services: rows.map((r) => `${r.service_id}@${r.service_version_range}`), renderer: input.renderer ?? null });
  return { appId, dependencies: rows.map((r) => ({ service: r.service_id, range: r.service_version_range })), renderer: input.renderer ?? null, tokens: input.tokens ?? null, theme: input.theme ?? null, warnings };
}

/** Who may change an app's dependencies: the app itself (its own token) or the builder who created it. */
export async function mayManageApp(registry: Registry, appId: string, who: { appSub?: string; builderId?: string }) {
  if (who.appSub && who.appSub === `app:${appId}`) return true;
  if (who.builderId) {
    const app = await registry.getClient(appId);
    return !!app && app.created_by === builderActor(who.builderId);
  }
  return false;
}
