// Resolve: from the services an app wants to the exact packages, catalogs and connection details it needs.
import { parseCatalogId, THEME_NAMES } from "@purplestar/contracts";
import { cmpVersion, satisfies, type Frozen, type PackageIndex } from "./files.js";
import type { ServiceStore, ServiceVersionRow } from "./service-store.js";

export interface CatalogNeed { id: string; name: string; major: number; minVersion: string; from: string }
export interface Manifest {
  id: string; name: string; version: string; description: string; personas: string[];
  health: string; deprecated?: boolean; replacement?: string;
  auth: { issuer: string; tokenEndpoint: string; scopes: Record<string, string>; allowSandboxClients?: boolean };
  interfaces: {
    a2ui?: { endpoint: string; catalogs: { id: string; minVersion: string }[]; surfaces: { id: string; summary: string; scopes: string[]; outcomes?: string[]; inputs?: Record<string, string>; examples: string[] }[]; actions: Record<string, string> };
    api?: { openapi: string };
    mcp?: { endpoint: string; transport: string; tools?: string[] };
    a2a?: { agentCard: string };
  };
  [k: string]: unknown;
}

export const RENDERER = "purplestar-a2ui-react";
export const TOKENS = "purplestar-tokens";

export function catalogNeeds(m: Manifest, aliases: Record<string, string> = {}): CatalogNeed[] {
  return (m.interfaces.a2ui?.catalogs ?? []).flatMap((c) => {
    const id = aliases[c.id] ?? c.id;
    const p = parseCatalogId(id);
    return p ? [{ id, name: p.name, major: p.major, minVersion: c.minVersion, from: `${m.id} ${m.version}` }] : [];
  });
}

/** Renderer versions (newest first) whose declared coverage includes every need at the same major, equal or higher minor. */
export function compatibleRenderers(index: PackageIndex | null, needs: CatalogNeed[]): string[] {
  if (!index) return [];
  return Object.entries(index.versions)
    .filter(([, v]) => needs.every((n) => { const cov = v.a2ui?.catalogs[n.id]; return !!cov && cmpVersion(cov, n.minVersion) >= 0; }))
    .map(([ver]) => ver)
    .sort((a, b) => cmpVersion(b, a));
}

export interface ResolveRequest { services: { id: string; version?: string }[]; theme?: string }
export interface ResolveDeps { store: ServiceStore; frozen: Frozen; linkBase: string; aliases?: Record<string, string> }

export type ResolveResult =
  | { ok: true; [k: string]: unknown }
  | { ok: false; error: "not_found" | "conflict" | "invalid_request"; message: string; conflicts?: string[]; options?: string[] };

export async function resolve(req: ResolveRequest, d: ResolveDeps): Promise<ResolveResult> {
  const aliases = d.aliases ?? {};
  if (!req.services?.length) return { ok: false, error: "invalid_request", message: "List at least one service: { services: [{ id, version? }] }" };
  const theme = req.theme ?? "classic";
  if (!(THEME_NAMES as readonly string[]).includes(theme)) return { ok: false, error: "invalid_request", message: `Unknown theme ${theme}. Themes: ${THEME_NAMES.join(", ")}` };

  // 1. Pick versions.
  const picked: { row: ServiceVersionRow; m: Manifest }[] = [];
  for (const s of req.services) {
    const row = s.version ? await d.store.version(s.id, s.version) : await d.store.latestActive(s.id);
    if (!row || row.status === "rejected") return { ok: false, error: "not_found", message: s.version ? `${s.id} has no registered version ${s.version}` : `${s.id} has no active version` };
    picked.push({ row, m: JSON.parse(row.manifest) as Manifest });
  }

  // 2. Catalog needs, merged per catalog ID (highest minimum wins).
  const needs = picked.flatMap((p) => catalogNeeds(p.m, aliases));
  const merged = new Map<string, CatalogNeed>();
  for (const n of needs) { const m = merged.get(n.id); if (!m || cmpVersion(n.minVersion, m.minVersion) > 0) merged.set(n.id, n); }

  // 3. Renderer.
  const rIndex = await d.frozen.packageIndex(RENDERER);
  const tIndex = await d.frozen.packageIndex(TOKENS);
  if (!rIndex || !tIndex) return { ok: false, error: "not_found", message: "No published renderer or tokens package. Run npm run release." };
  const renderers = compatibleRenderers(rIndex, [...merged.values()]);
  if (!renderers.length) return { ok: false, error: "conflict", ...(await explainConflict(picked, needs, rIndex, d.store, aliases)) };
  const rv = renderers[0];
  const r = rIndex.versions[rv];

  // 4. Tokens version satisfying the renderer's peer range.
  const tokenRange = r.peerDependencies["@purplestar/tokens"] ?? "*";
  const tv = Object.keys(tIndex.versions).filter((v) => satisfies(v, tokenRange)).sort((a, b) => cmpVersion(b, a))[0];
  if (!tv) return { ok: false, error: "conflict", message: `@purplestar/a2ui-react ${rv} needs @purplestar/tokens ${tokenRange}, which is not published.` };
  const t = tIndex.versions[tv];

  // 5. Everything the app needs.
  const peers = Object.entries(r.peerDependencies).filter(([n]) => n !== "@purplestar/tokens").map(([n, range]) => `"${n}@${range.split("||").at(-1)!.trim()}"`);
  const catalogs = [...merged.values()].map((n) => ({ id: n.id, version: n.minVersion }));
  const issuer = picked[0].m.auth.issuer;
  const scopes = [...new Set(picked.flatMap((p) => Object.keys(p.m.auth.scopes)))];
  return {
    ok: true,
    theme,
    services: picked.map(({ row, m }) => ({
      id: m.id, version: m.version, status: row.status, replacement: row.replacement, personas: m.personas,
      audience: m.id, scopes: Object.keys(m.auth.scopes), allowSandboxClients: !!m.auth.allowSandboxClients,
      docs: `${d.linkBase}/services/${m.id}`,
      interfaces: {
        ...(m.interfaces.a2ui ? { a2ui: { endpoint: m.interfaces.a2ui.endpoint, catalogs: m.interfaces.a2ui.catalogs, surfaces: m.interfaces.a2ui.surfaces.map((s) => ({ id: s.id, summary: s.summary, scopes: s.scopes, outcomes: s.outcomes ?? [], inputs: s.inputs ?? {}, examples: s.examples })), actions: m.interfaces.a2ui.actions } } : {}),
        ...(m.interfaces.api ? { api: { openapi: m.interfaces.api.openapi, docs: `${d.linkBase}/services/${m.id}#api` } } : {}),
        ...(m.interfaces.mcp ? { mcp: m.interfaces.mcp } : {}),
        ...(m.interfaces.a2a ? { a2a: m.interfaces.a2a } : {}),
      },
    })),
    catalogs,
    packages: {
      "@purplestar/a2ui-react": { version: rv, tarball: r.tarball, integrity: r.integrity, coverage: r.a2ui?.catalogs ?? {} },
      "@purplestar/tokens": { version: tv, tarball: t.tarball, integrity: t.integrity },
    },
    install: `npm install ${r.tarball} ${t.tarball} ${peers.join(" ")}`,
    // Tarballs need a credential: npm sends ALMANAC_TOKEN only to Almanac's host with this .npmrc line.
    npmrc: `//${new URL(r.tarball).host}/:_authToken=\${ALMANAC_TOKEN}`,
    rendererSetup: rendererSnippet(catalogs, theme),
    auth: { tokenEndpoint: `${issuer}/oauth/token`, issuer, jwksUrl: `${issuer}/.well-known/jwks.json`, grant: "client_credentials", clientAuth: "HTTP Basic", scopes, audiences: picked.map((p) => p.m.id) },
    notes: [
      "Call services only from your server side (a BFF). Browsers never hold the client secret or a service token.",
      "Persona is fixed per client and comes from the token; never send it as a header.",
      "Cache the token until 60 seconds before it expires.",
    ],
  };
}

export function rendererSnippet(catalogs: { id: string; version: string }[], theme: string) {
  return [
    `import { createRenderer } from "@purplestar/a2ui-react";`,
    `import "@purplestar/tokens/css/${theme}.css";`,
    `import "@purplestar/a2ui-react/styles.css";`,
    ``,
    `// Wrap your app in an element with data-ps-theme="${theme}".`,
    `export const renderer = createRenderer({`,
    `  theme: "${theme}",`,
    `  catalogs: ${JSON.stringify(catalogs, null, 2).replace(/\n/g, "\n  ")},`,
    `  onAction: async (action) => (await fetch("/bff/a2ui/<serviceId>", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: "1.0", action }) })).json(),`,
    `  onOutcome: (outcome) => { /* for example quote.created: navigate in your app */ },`,
    `});`,
    `// Render: <renderer.Surface surfaceId="..." />  Apply server messages: renderer.process(messages)`,
  ].join("\n");
}

async function explainConflict(picked: { row: ServiceVersionRow; m: Manifest }[], needs: CatalogNeed[], rIndex: PackageIndex, store: ServiceStore, aliases: Record<string, string>) {
  const conflicts: string[] = [];
  const options: string[] = [];
  const byName = new Map<string, CatalogNeed[]>();
  for (const n of needs) byName.set(n.name, [...(byName.get(n.name) ?? []), n]);

  // Different majors of the same catalog.
  for (const [name, list] of byName) {
    const majors = [...new Set(list.map((n) => n.major))].sort((a, b) => b - a);
    if (majors.length < 2) continue;
    const hi = list.filter((n) => n.major === majors[0]), lo = list.filter((n) => n.major !== majors[0]);
    const both = Object.entries(rIndex.versions).some(([, v]) => list.every((n) => { const cov = v.a2ui?.catalogs[n.id]; return !!cov && cmpVersion(cov, n.minVersion) >= 0; }));
    if (both) continue;
    conflicts.push(`${hi.map((n) => n.from).join(" and ")} ${hi.length > 1 ? "need" : "needs"} ${name}/v${majors[0]}, but ${lo.map((n) => n.from).join(" and ")} only ${lo.length > 1 ? "support" : "supports"} ${lo.map((n) => `${name}/v${n.major}`).filter((x, i, a) => a.indexOf(x) === i).join(", ")}. No @purplestar/a2ui-react version renders both majors.`);
    for (const n of hi) {
      const sid = n.from.split(" ")[0];
      const older = (await store.versions(sid)).filter((v) => v.status !== "rejected").find((v) => catalogNeeds(JSON.parse(v.manifest), aliases).some((x) => x.name === name && majors.slice(1).includes(x.major)));
      if (older) options.push(`Pin ${sid} to ${older.version}, which uses ${name}/v${majors[1]}.`);
    }
    for (const n of lo) options.push(`Ask the ${n.from.split(" ")[0]} team for a version that supports ${name}/v${majors[0]}.`);
    options.push(`Use the services in separate apps (or separate surfaces with separate renderers) until both support ${name}/v${majors[0]}.`);
  }

  // A minimum minor no published renderer reaches.
  if (!conflicts.length) {
    const latest = Object.keys(rIndex.versions).sort((a, b) => cmpVersion(b, a))[0];
    const cov = rIndex.versions[latest]?.a2ui?.catalogs ?? {};
    for (const n of needs) {
      const have = cov[n.id];
      if (!have) conflicts.push(`${n.from} needs ${n.name}/v${n.major}, which no @purplestar/a2ui-react version covers.`);
      else if (cmpVersion(have, n.minVersion) < 0) conflicts.push(`${n.from} needs ${n.name}/v${n.major} ${n.minVersion}, but the newest @purplestar/a2ui-react (${latest}) covers it up to ${have}.`);
    }
    for (const p of picked) {
      const older = (await store.versions(p.m.id)).filter((v) => v.status !== "rejected" && cmpVersion(v.version, p.m.version) < 0)
        .find((v) => compatibleRenderers(rIndex, catalogNeeds(JSON.parse(v.manifest), aliases)).length);
      if (older && conflicts.some((c) => c.startsWith(p.m.id))) options.push(`Pin ${p.m.id} to ${older.version}, which a published renderer supports.`);
    }
    options.push("Wait for a renderer release that covers the newer catalog version (npm run release).");
  }
  return { message: conflicts.join(" ") || "No renderer version covers every required catalog.", conflicts, options };
}

export interface AppCheck { renderer: string; tokens?: string; theme?: string; services: { id: string; version?: string }[] }
/** POST /api/v1/validate/app: does this app's renderer, tokens and theme fit the services it uses? */
export async function validateApp(app: AppCheck, d: ResolveDeps) {
  const errors: string[] = [], warnings: string[] = [];
  const aliases = d.aliases ?? {};
  const rIndex = await d.frozen.packageIndex(RENDERER);
  const tIndex = await d.frozen.packageIndex(TOKENS);
  const r = rIndex?.versions[app.renderer];
  if (!r) errors.push(`@purplestar/a2ui-react ${app.renderer} is not published (published: ${Object.keys(rIndex?.versions ?? {}).join(", ") || "none"})`);
  if (app.theme && !(THEME_NAMES as readonly string[]).includes(app.theme)) errors.push(`Unknown theme ${app.theme}. Themes: ${THEME_NAMES.join(", ")}`);
  if (app.tokens) {
    if (!tIndex?.versions[app.tokens]) errors.push(`@purplestar/tokens ${app.tokens} is not published`);
    else if (r && !satisfies(app.tokens, r.peerDependencies["@purplestar/tokens"] ?? "*")) errors.push(`@purplestar/a2ui-react ${app.renderer} needs @purplestar/tokens ${r.peerDependencies["@purplestar/tokens"]}, not ${app.tokens}`);
  }
  for (const s of app.services ?? []) {
    const row = s.version ? await d.store.version(s.id, s.version) : await d.store.latestActive(s.id);
    if (!row) { errors.push(s.version ? `${s.id} ${s.version} is not registered` : `${s.id} has no active version`); continue; }
    if (row.status === "deprecated") warnings.push(`${s.id} ${row.version} is deprecated${row.replacement ? `; use ${row.replacement}` : ""}`);
    const latest = await d.store.latestActive(s.id);
    if (latest && cmpVersion(latest.version, row.version) > 0) warnings.push(`${s.id} ${latest.version} is available (you use ${row.version})`);
    if (!r) continue;
    for (const n of catalogNeeds(JSON.parse(row.manifest) as Manifest, aliases)) {
      const cov = r.a2ui?.catalogs[n.id];
      if (!cov) errors.push(`${n.from} needs ${n.name}/v${n.major}, which @purplestar/a2ui-react ${app.renderer} does not render`);
      else if (cmpVersion(cov, n.minVersion) < 0) errors.push(`${n.from} needs ${n.name}/v${n.major} ${n.minVersion}; @purplestar/a2ui-react ${app.renderer} covers up to ${cov}`);
    }
  }
  if (rIndex && r && rIndex.latest !== app.renderer && cmpVersion(rIndex.latest, app.renderer) > 0) warnings.push(`@purplestar/a2ui-react ${rIndex.latest} is available`);
  return { ok: errors.length === 0, errors, warnings };
}
