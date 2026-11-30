// MCP validate_app: static checks on what an app shares about itself, plus the compatibility check.
import { tokens as TOKENS, COMPAT_V1 } from "@purplestar/tokens";
import { validateApp, type ResolveDeps } from "./resolve.js";

export type Severity = "error" | "warning" | "info";
export interface Finding { severity: Severity; rule: string; message: string; where?: string }

export interface AppFiles {
  /** package.json as text or object. */
  packageJson: string | Record<string, unknown>;
  /** Surfaces the app renders, as "serviceId/surfaceId" or { service, surface }. */
  usedSurfaces?: (string | { service: string; surface: string })[];
  /** CSS variable or token name -> value the app overrides. */
  tokenOverrides?: Record<string, string>;
  /** Sample CSS from the app. */
  styleRules?: string;
  /** BFF config or source (wrangler.jsonc, worker code). */
  bffConfig?: string | Record<string, unknown>;
  /** Browser-side source or built bundle text, checked for service URLs and secrets. */
  browserSource?: string;
  theme?: string;
}

const CATALOG_COMPONENTS = ["Stepper", "ChoicePicker", "OptionTable", "PriceSummary", "StatRow"];
const SECRET_PATTERNS: [RegExp, string][] = [
  [/\b(app|svc|bld)_[A-Za-z0-9_-]{20,}/, "a client secret or key"],
  [/client_secret/i, "a client_secret field"],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./, "a JWT"],
  [/authorization['"]?\s*[:=]\s*['"`]Bearer/i, "an Authorization header"],
];

const tarballVersion = (spec: string) => /\/(\d+\.\d+\.\d+)\.tgz$/.exec(spec)?.[1] ?? null;

export async function checkApp(files: AppFiles, d: ResolveDeps & { serviceHosts: string[] }): Promise<{ ok: boolean; findings: Finding[] }> {
  const findings: Finding[] = [];
  const add = (severity: Severity, rule: string, message: string, where?: string) => findings.push({ severity, rule, message, ...(where ? { where } : {}) });

  // ---- package.json: platform packages must be exact tarball URLs ----
  let pkg: Record<string, any> = {};
  try { pkg = typeof files.packageJson === "string" ? JSON.parse(files.packageJson) : files.packageJson; } catch { add("error", "package-json", "package.json is not valid JSON"); }
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) } as Record<string, string>;
  const versions: Record<string, string | null> = {};
  for (const name of ["@purplestar/a2ui-react", "@purplestar/tokens"]) {
    const spec = deps[name];
    if (!spec) { add(name === "@purplestar/a2ui-react" ? "error" : "warning", "platform-package-missing", `${name} is not a dependency`); versions[name] = null; continue; }
    const v = tarballVersion(spec);
    if (!v) add("error", "platform-package-range", `${name} is "${spec}". Platform packages must be the exact tarball URL from resolve, not a range or a registry version.`, "package.json");
    versions[name] = v;
  }
  for (const [name, spec] of Object.entries(deps)) if (name.startsWith("@purplestar/") && !["@purplestar/a2ui-react", "@purplestar/tokens"].includes(name)) add("warning", "platform-package-unknown", `${name} (${spec}) is not a published platform package`);

  // ---- compatibility (renderer coverage, tokens peer range, deprecated services) ----
  const services = (files.usedSurfaces ?? []).map((u) => (typeof u === "string" ? u.split("/")[0] : u.service)).filter((v, i, a) => v && a.indexOf(v) === i);
  if (versions["@purplestar/a2ui-react"]) {
    const r = await validateApp({ renderer: versions["@purplestar/a2ui-react"]!, tokens: versions["@purplestar/tokens"] ?? undefined, theme: files.theme, services: services.map((id) => ({ id })) }, d);
    for (const e of r.errors) add("error", "compatibility", e);
    for (const w of r.warnings) add("warning", "compatibility", w);
  }
  // Surfaces the app uses must exist.
  for (const u of files.usedSurfaces ?? []) {
    const [service, surface] = typeof u === "string" ? u.split("/") : [u.service, u.surface];
    const row = await d.store.latestActive(service);
    if (!row) continue;
    const m = JSON.parse(row.manifest);
    if (surface && !m.interfaces?.a2ui?.surfaces?.some((s: { id: string }) => s.id === surface)) add("error", "unknown-surface", `${service} has no surface ${surface}`);
  }

  // ---- tokens: only customizable ones may be overridden ----
  const theme = (files.theme ?? "pure1") as keyof typeof TOKENS;
  const known = TOKENS[theme] ?? TOKENS.pure1;
  for (const [k, v] of Object.entries(files.tokenOverrides ?? {})) {
    // 1.x names (--ps-color-accent, ...) resolve through the compatibility layer to the 2.x token they use.
    const viaCompat = /^var\((--ps-theme-[a-z0-9-]+)\)$/.exec(COMPAT_V1[k] ?? "")?.[1];
    const t = known.find((x) => x.cssVar === k || x.name === k || `--ps-${x.name.replace(/\./g, "-")}` === k || (viaCompat && x.cssVar === viaCompat));
    if (!t) add("error", "unknown-token", `${k} is not a PurpleStar token`);
    else if (!t.customizable) add("error", "locked-token", `${t.name} is a locked base token. Only tokens marked customizable may be overridden.`);
    if (/#[0-9a-f]{3,8}\b/i.test(v) && t?.type !== "color") add("warning", "token-value", `${k} gets a color value`);
  }

  // ---- styles: no raw hex, no restyling of catalog components ----
  const css = files.styleRules ?? "";
  css.split("\n").forEach((line, i) => {
    if (/#[0-9a-fA-F]{3,8}\b/.test(line) && !/^\s*(\/\/|\/\*|\*)/.test(line)) add("error", "raw-hex", "Raw hex color. Use a token: var(--ps-…).", `styleRules line ${i + 1}`);
    if (/\.ps2?-[a-z-]+/.test(line)) add("warning", "component-internals", "Styling renderer internals (.ps-*, .ps2-*) breaks on renderer upgrades. Theme with tokens instead.", `styleRules line ${i + 1}`);
  });

  // ---- hand-built catalog components ----
  const src = files.browserSource ?? "";
  for (const c of CATALOG_COMPONENTS) if (new RegExp(`(function|const|class)\\s+${c}\\b`).test(src)) add("error", "hand-built-component", `${c} is a catalog component. Render it from the service's A2UI payload with @purplestar/a2ui-react; don't rebuild it.`);

  // ---- browser bundle: no service URLs or secrets ----
  for (const host of d.serviceHosts) if (host && src.includes(host)) add("error", "service-url-in-browser", `The browser code contains the service host ${host}. Call services only from the BFF.`);
  if (/\/oauth\/token/.test(src)) add("error", "token-endpoint-in-browser", "The browser code calls the token endpoint. Only the BFF gets tokens.");
  for (const [re, what] of SECRET_PATTERNS) if (re.test(src)) add("error", "secret-in-browser", `The browser code contains ${what}.`);
  if (/X-Demo-Persona|x-persona/i.test(src)) add("error", "persona-header", "Persona comes from the token, never from a header.");

  // ---- BFF config ----
  const bff = typeof files.bffConfig === "string" ? files.bffConfig : JSON.stringify(files.bffConfig ?? "");
  if (bff) {
    for (const [re, what] of SECRET_PATTERNS.slice(0, 1)) if (re.test(bff)) add("error", "secret-in-config", `The BFF config contains ${what}. Use wrangler secret put.`);
    if (/"?APP_CLIENT_SECRET"?\s*:/.test(bff)) add("error", "secret-in-vars", "APP_CLIENT_SECRET is in vars. It must be a Worker secret.");
    if (!/run_worker_first/.test(bff) && /assets/.test(bff)) add("warning", "bff-routing", "Set assets.run_worker_first to [\"/bff/*\"] so /bff routes reach the Worker.");
    if (/access-control-allow-origin/i.test(bff)) add("warning", "cors", "The BFF sets CORS headers. It is same-origin; it needs none.");
  }

  if (!findings.length) add("info", "ok", "No problems found.");
  return { ok: !findings.some((f) => f.severity === "error"), findings };
}
