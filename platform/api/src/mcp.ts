// MCP server at /mcp (Streamable HTTP, stateless). Every call needs a signed-in builder: an OAuth access token from
// the builder sign-in (oauth.ts) or, for agents without a browser, the builder key (Authorization: Bearer bld_...).
// Tool arguments and results are never logged; the audit log records who connected and which tool or skill they used.
import { createMcpHandler, getMcpAuthContext } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { SkillCatalog, memorySkillFiles } from "@modelcontextprotocol/server/ext/skills";
import { z } from "zod";
import { THEME_NAMES } from "@purplestar/contracts";
import { tokens as TOKENS, TOKENS_VERSION } from "@purplestar/tokens";
import {
  createSandboxApp, deleteSandboxApp, setAppDependencies, mayManageApp, listServices, resolve, scaffoldApp, checkApp,
  loadDeclaredCatalogs, validatePayload, parseCatalogRef, capabilitiesOf, assetsFileSource, substitute, RegistryError, type Manifest,
} from "@almanac/core";
import type { Env } from "./env.js";
import { depsFor } from "./rest.js";
import { frozenFor } from "./files-routes.js";

const base = (env: Env) => env.PLATFORM_URL.replace(/\/$/, "");

/**
 * Skills over the MCP Skills extension (SEP-2640, `io.modelcontextprotocol/skills`): `skills/list` and `skills/get`
 * return each skill's frontmatter and its files with SHA-256 digests, and the files are resources at
 * `skill://<name>/SKILL.md` (also in `resources/list`, for clients without the extension). The catalog is built once
 * per isolate from the deployed skill files, with this host filled in; a deploy starts new isolates, so it is never stale.
 */
const catalogs = new Map<string, Promise<SkillCatalog>>();
export function skillCatalog(env: Env, options: { strict?: boolean } = {}): Promise<SkillCatalog> {
  const key = base(env);
  let catalog = catalogs.get(key);
  if (!catalog) {
    catalog = loadSkills(env, options.strict ?? false);
    catalogs.set(key, catalog);
    catalog.catch(() => catalogs.delete(key));
  }
  return catalog;
}
async function loadSkills(env: Env, strict: boolean): Promise<SkillCatalog> {
  const src = assetsFileSource(env.ASSETS);
  const index = JSON.parse((await src.text("skills/index.json")) ?? "{}") as { skills?: { name: string }[] };
  const files: Record<string, string> = {};
  for (const { name } of index.skills ?? []) {
    if (!/^[a-z0-9-]+$/.test(name)) continue;
    const text = await src.text(`skills/${name}/SKILL.md`);
    if (text) files[`${name}/SKILL.md`] = substitute(text, base(env));
  }
  // Private: a skill is served only to a signed-in builder, so a shared cache must not keep it.
  return SkillCatalog.load(memorySkillFiles(files), { cacheHint: { ttlMs: 5 * 60_000, cacheScope: "private" }, strict });
}
const ok = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });
const fail = (message: string) => ({ isError: true, content: [{ type: "text" as const, text: message }] });
const Theme = z.enum(THEME_NAMES).default("classic");
const ServiceRef = z.object({ id: z.string().describe("Service ID, for example sales.quote"), version: z.string().optional().describe("Exact version; omit for the latest active") });

export function buildServer(env: Env, ctx: ExecutionContext, skills: SkillCatalog): McpServer {
  const server = new McpServer({ name: "almanac", version: "1.0.0" }, {
    instructions: "Almanac is the PurpleStar service registry. Start with search_services, inspect with get_service and get_catalog, then resolve to get exact packages. Load the Almanac skills (skills/list, or the skill:// resources) for the full workflow. Services own logic; apps own layout, navigation and theme. Browsers never hold secrets: call services from a BFF.",
  });
  const d = depsFor(env);
  const frozen = frozenFor(env);
  const builderId = (getMcpAuthContext()?.props.builderId as string | null | undefined) ?? null;

  // ---------- read tools ----------
  server.registerTool("search_services", {
    title: "Search services",
    description: "Find PurpleStar services by capability. Searches surfaces, actions, API operations, MCP tools and A2A skills together.",
    inputSchema: z.object({ query: z.string().optional(), persona: z.enum(["partner", "seller", "customer"]).optional(), interface: z.enum(["a2ui", "api", "mcp", "a2a"]).optional() }),
    annotations: { readOnlyHint: true },
  }, async ({ query, persona, interface: iface }) => {
    const list = await listServices(d.registry, d.store, { q: query, persona, interface: iface });
    const out = [];
    for (const s of list) {
      const row = await d.store.latestActive(s.id);
      const m = row ? (JSON.parse(row.manifest) as Manifest) : null;
      out.push({ id: s.id, name: s.name, summary: s.description, latestVersion: s.version, personas: s.personas, interfaces: s.interfaces, surfaces: m?.interfaces.a2ui?.surfaces.map((x) => ({ id: x.id, summary: x.summary })) ?? [], health: s.health, matches: s.matches });
    }
    return ok({ services: out });
  });

  server.registerTool("get_service", {
    title: "Get a service",
    description: "Manifest, examples, actions, scopes, outcomes, personas, health and owner of one service. Includes the first example payload of each surface.",
    inputSchema: ServiceRef,
    annotations: { readOnlyHint: true },
  }, async ({ id, version }) => {
    const svc = await d.registry.getService(id);
    if (!svc) return fail(`No service ${id}. Use search_services.`);
    const row = version ? await d.store.version(id, version) : await d.store.latestActive(id);
    if (!row) return fail(version ? `${id} has no version ${version}` : `${id} has no active version`);
    const m = JSON.parse(row.manifest) as Manifest;
    const ifaces = await d.store.interfaces(id, row.version);
    const examples: Record<string, unknown> = {};
    for (const s of m.interfaces.a2ui?.surfaces ?? []) {
      const url = s.examples[0];
      if (!url) continue;
      try { const r = await d.fetch(url); examples[s.id] = r.ok ? JSON.parse(r.text) : `example returned ${r.status}`; } catch { examples[s.id] = "example unavailable"; }
    }
    const health = await d.store.latestHealth(id);
    return ok({
      id, version: row.version, status: row.status, replacement: row.replacement, owner: { team: svc.owner_team, contact: svc.contact_email },
      personas: m.personas, scopes: m.auth.scopes, allowSandboxClients: !!m.auth.allowSandboxClients, tokenEndpoint: m.auth.tokenEndpoint,
      a2ui: m.interfaces.a2ui ? { endpoint: m.interfaces.a2ui.endpoint, catalogs: m.interfaces.a2ui.catalogs, surfaces: m.interfaces.a2ui.surfaces, actions: m.interfaces.a2ui.actions } : null,
      api: ifaces.find((i) => i.type === "api")?.descriptor ? JSON.parse(ifaces.find((i) => i.type === "api")!.descriptor!) : null,
      mcp: m.interfaces.mcp ?? null, a2a: m.interfaces.a2a ?? null,
      capabilities: capabilitiesOf(m, ifaces).length,
      health: health ? { ok: !!health.ok, checkedAt: health.checked_at, latencyMs: health.latency_ms } : null,
      examples,
      docs: `${base(env)}/services/${id}`,
    });
  });

  server.registerTool("get_catalog", {
    title: "Get a catalog",
    description: "Components of a catalog (core or sales): props, allowed children and usage instructions for agents. Follow the A2UI v1.0 message format exactly.",
    inputSchema: z.object({ name: z.string().describe("core or sales"), version: z.string().optional().describe("major.minor, for example 1.1; omit for the latest") }),
    annotations: { readOnlyHint: true },
  }, async ({ name, version }) => {
    const all = (await frozen.catalogs()).filter((c) => c.name === name);
    if (!all.length) return fail(`No catalog ${name}. Catalogs: ${[...new Set((await frozen.catalogs()).map((c) => c.name))].join(", ")}`);
    const major = version ? Number(version.split(".")[0]) : Math.max(...all.map((c) => c.major));
    const doc = await frozen.catalog(name, major, version);
    if (!doc) return fail(`${name} has no version ${version}. Versions: ${all.map((c) => c.version).join(", ")}`);
    return ok({
      catalogId: doc.catalogId, version: doc.metadata?.extensions?.purplestar?.version, protocolVersion: doc.protocolVersion, instructions: doc.instructions,
      versions: all.map((c) => c.version),
      components: Object.fromEntries(Object.entries(doc.components).map(([n, def]) => {
        const props = Object.assign({}, ...(def.allOf ?? []).map((p) => p.properties ?? {}));
        delete (props as Record<string, unknown>).component;
        return [n, { description: def.description, instructions: def.metadata?.extensions?.purplestar?.instructions, since: def.metadata?.extensions?.purplestar?.since, required: (def.allOf ?? []).flatMap((p) => p.required ?? []).filter((r) => r !== "component"), allowedChildren: def.allowedChildren ?? null, props }];
      })),
      rules: ["Component IDs are UAX #31 identifiers (letters, digits, underscore).", "Set \"@catalogId\" on a component that is not in the surface's default catalog.", "Bind data with { \"@path\": \"/json/pointer\" }.", "Never send styling; apps theme with tokens."],
    });
  });

  server.registerTool("list_components", {
    title: "List components",
    description: "Every component across catalogs (or one catalog) with a one-line usage note and a gallery link for the theme.",
    inputSchema: z.object({ catalog: z.string().optional().describe("core or sales"), theme: Theme }),
    annotations: { readOnlyHint: true },
  }, async ({ catalog, theme }) => {
    const out = [];
    const groups = new Map<string, number>();
    for (const c of await frozen.catalogs()) if (!catalog || c.name === catalog) groups.set(c.name, Math.max(groups.get(c.name) ?? 0, c.major));
    for (const [name, major] of groups) {
      const doc = await frozen.catalog(name, major);
      for (const [n, def] of Object.entries(doc?.components ?? {})) out.push({ component: n, catalog: `${name}/v${major}`, catalogId: doc!.catalogId, since: def.metadata?.extensions?.purplestar?.since, usage: def.metadata?.extensions?.purplestar?.instructions ?? def.description, gallery: `${base(env)}/components#${n}` });
    }
    return ok({ theme, components: out });
  });

  server.registerTool("get_design_tokens", {
    title: "Get design tokens",
    description: "Design tokens for a theme: CSS variable, value, and whether an app may customize it. Base tokens are locked.",
    inputSchema: z.object({ theme: Theme }),
    annotations: { readOnlyHint: true },
  }, async ({ theme }) => ok({
    package: `@purplestar/tokens ${TOKENS_VERSION}`, theme, css: `@purplestar/tokens/css/${theme}.css`, root: `data-ps-theme="${theme}"`,
    tokens: TOKENS[theme].map((t) => ({ name: t.name, cssVar: t.cssVar, type: t.type, value: t.value, customizable: t.customizable })),
  }));

  server.registerTool("resolve", {
    title: "Resolve",
    description: "Exact renderer and tokens tarball URLs, an npm install command, the renderer setup snippet, service endpoints, scopes and the token endpoint for the services an app uses. Returns a readable conflict when nothing fits.",
    inputSchema: z.object({ services: z.array(ServiceRef).min(1).max(20), theme: Theme }),
    annotations: { readOnlyHint: true },
  }, async ({ services, theme }) => {
    const r = await resolve({ services, theme }, { store: d.store, frozen, linkBase: base(env) });
    return r.ok ? ok(r) : { ...fail(r.message), content: [{ type: "text" as const, text: JSON.stringify(r, null, 2) }] };
  });

  server.registerTool("scaffold_app", {
    title: "Scaffold an app",
    description: "A file set and commands for a new app: React + Vite SPA plus a BFF Worker that gets and caches tokens and forwards actions. Write the files into the workspace yourself.",
    inputSchema: z.object({ appName: z.string().min(1).max(60), framework: z.literal("react-vite").default("react-vite"), services: z.array(ServiceRef).min(1).max(10), theme: Theme }),
    annotations: { readOnlyHint: true },
  }, async ({ appName, services, theme }) => {
    const r = await resolve({ services, theme }, { store: d.store, frozen, linkBase: base(env) });
    if (!r.ok) return fail(`Resolve failed: ${r.message}`);
    return ok(scaffoldApp({ appName, theme, platformUrl: base(env) }, r as never));
  });

  server.registerTool("validate_payload", {
    title: "Validate a payload",
    description: "Check A2UI v1.0 messages against the catalogs you declare, as \"<catalogId>@<major.minor>\".",
    inputSchema: z.object({ catalogs: z.array(z.string()).min(1), messages: z.array(z.unknown()) }),
    annotations: { readOnlyHint: true },
  }, async ({ catalogs, messages }) => {
    const refs = catalogs.map((x) => parseCatalogRef(x));
    if (refs.some((r) => !r)) return fail(`Catalogs must look like "<catalogId>@1.0". Got: ${catalogs.join(", ")}`);
    const { docs, errors } = await loadDeclaredCatalogs(frozen, refs as never);
    if (errors.length) return fail(errors.join("\n"));
    return ok(validatePayload(messages, docs));
  });

  server.registerTool("validate_app", {
    title: "Validate an app",
    description: "Findings by severity for an app: raw hex colors, version ranges on platform packages, locked token overrides, hand-built catalog components, service URLs or secrets in the browser code, BFF config problems, and renderer compatibility with the surfaces used.",
    inputSchema: z.object({
      packageJson: z.union([z.string(), z.record(z.string(), z.unknown())]),
      usedSurfaces: z.array(z.string()).optional().describe("serviceId/surfaceId, for example sales.quote/quote.builder"),
      tokenOverrides: z.record(z.string(), z.string()).optional(),
      styleRules: z.string().max(100_000).optional(),
      bffConfig: z.union([z.string().max(100_000), z.record(z.string(), z.unknown())]).optional(),
      browserSource: z.string().max(200_000).optional().describe("Browser-side source or the built bundle"),
      theme: z.enum(THEME_NAMES).optional(),
    }),
    annotations: { readOnlyHint: true },
  }, async (input) => {
    const hosts = (await d.registry.listServices()).map((s) => s.allowed_host);
    return ok(await checkApp(input, { store: d.store, frozen, linkBase: base(env), serviceHosts: hosts }));
  });

  // ---------- write tools: only with a builder key ----------
  if (builderId) {
    server.registerTool("create_sandbox_app", {
      title: "Create a sandbox app",
      description: "Create an app client for development: persona customer, read scopes only, limited to services that allow sandbox clients, secret valid 14 days. The secret is returned once: store it as a Worker secret immediately and never print it.",
      inputSchema: z.object({ appName: z.string().min(1).max(60), services: z.array(z.string()).min(1).max(10) }),
    }, async ({ appName, services }) => {
      try {
        const app = await createSandboxApp(d.registry, d.store, builderId, { name: appName, services });
        return ok({
          ...app, tokenEndpoint: `${base(env)}/oauth/token`,
          storeSecrets: [
            "Write each value to a private temp file (no echo), then:",
            "npx wrangler secret put APP_CLIENT_ID < .client-id && rm .client-id",
            "npx wrangler secret put APP_CLIENT_SECRET < .client-secret && rm .client-secret",
            "For wrangler dev, put them in .dev.vars (gitignored).",
          ],
          warning: "This is the only time the secret is shown. Do not print it, log it or commit it.",
        });
      } catch (e) { return e instanceof RegistryError ? fail(e.message) : fail("Could not create the sandbox app."); }
    });

    server.registerTool("delete_sandbox_app", {
      title: "Delete a sandbox app",
      description: "Delete a sandbox app you created: its secret is revoked at once and it no longer counts toward your limit of sandbox apps. Use it for throwaway apps and test runs.",
      inputSchema: z.object({ appId: z.string().min(1).max(80) }),
    }, async ({ appId }) => {
      try { return ok(await deleteSandboxApp(d.registry, builderId, appId)); }
      catch (e) { return e instanceof RegistryError ? fail(e.message) : fail("Could not delete the sandbox app."); }
    });

    server.registerTool("register_app", {
      title: "Register an app's dependencies",
      description: "Record which services (and version ranges), renderer, tokens version and theme an app uses, so service teams see their consumers. Only for apps you created.",
      inputSchema: z.object({ appId: z.string(), dependencies: z.array(z.object({ id: z.string(), range: z.string().default("*") })).min(1), renderer: z.string().optional(), tokens: z.string().optional(), theme: z.enum(THEME_NAMES).optional() }),
    }, async ({ appId, dependencies, renderer, tokens, theme }) => {
      if (!(await mayManageApp(d.registry, appId, { builderId }))) return fail(`You can only register apps you created. ${appId} was not created with your builder key.`);
      try { return ok(await setAppDependencies(d.registry, d.store, appId, { services: dependencies, renderer, tokens, theme }, `builder:${builderId}`)); }
      catch (e) { return e instanceof RegistryError ? fail(e.message) : fail("Could not register the app."); }
    });
  }

  // ---------- skills (MCP Skills extension) ----------
  skills.attach(server);
  void ctx;
  return server;
}

/**
 * Every call is authenticated before it gets here (OAuth sign-in or builder key, see oauth.ts). The builder is checked
 * again on each call, so suspending a builder ends their MCP sessions at once, whatever tokens they still hold.
 */
export async function handleMcp(req: Request, env: Env, ctx: ExecutionContext, props: { builderId?: string; via?: string } | undefined): Promise<Response> {
  const builderId = props?.builderId ?? null;
  const b = builderId ? await depsFor(env).registry.getBuilder(builderId) : null;
  if (!b || b.status !== "active") {
    const meta = `${base(env)}/.well-known/oauth-protected-resource/mcp`;
    return Response.json({ error: "invalid_token", message: "This builder is suspended or no longer exists. Ask an Almanac admin." }, { status: 401, headers: { "www-authenticate": `Bearer realm="almanac", error="invalid_token", resource_metadata="${meta}"` } });
  }
  await auditCall(req, env, b.id, props?.via ?? "oauth");
  const skills = await skillCatalog(env);
  const handler = createMcpHandler(() => buildServer(env, ctx, skills), { route: "/mcp", corsOptions: false, authContext: { props: { builderId } } });
  return handler(req, env, ctx);
}

/**
 * Agents check in: a session start (initialize), every tool call, skill lookup and skill read is written to the audit log
 * with the builder, the method and the tool or resource name. Never the arguments or results.
 */
async function auditCall(req: Request, env: Env, builderId: string, via: string) {
  if (req.method !== "POST") return;
  let msgs: unknown;
  try { msgs = await req.clone().json(); } catch { return; }
  const registry = depsFor(env).registry;
  for (const m of (Array.isArray(msgs) ? msgs : [msgs]).slice(0, 20) as { method?: unknown; params?: { name?: unknown; uri?: unknown } }[]) {
    const method = typeof m?.method === "string" ? m.method : null;
    const entry = method === "initialize" ? { action: "mcp.connect", name: null }
      : method === "tools/call" ? { action: "mcp.tool", name: m.params?.name }
      : method === "resources/read" ? { action: "mcp.resource", name: m.params?.uri }
      : method === "skills/get" ? { action: "mcp.skill", name: m.params?.uri }
      : null;
    if (entry) await registry.audit(`builder:${builderId}`, entry.action, typeof entry.name === "string" ? entry.name.slice(0, 100) : null, { via });
  }
}
