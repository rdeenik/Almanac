// @purplestar/tokens build. DTCG sources (tokens/base.tokens.json palette + tokens/themes/*.tokens.json semantic
// themes) become:
//   dist/css/themes.css      palette on :root, every theme scoped to .ps-theme-<id> / [data-ps-theme="<id>"],
//                            mapped onto the upstream --a2ui-* variables, plus --chart-* variables
//   dist/css/fonts.css       @font-face rules for the self-hosted fonts in dist/fonts (OFL licences included)
//   dist/css/aliases.css     short alias variables (--ps-color-bg, ...) defined from the semantic tokens; the renderer's core/v1 and sales/v1 components use them
//   dist/css/<theme>.css     fonts + themes + aliases, for one theme
//   dist/css/all.css         same, every theme
//   dist/index.js(.d.ts)     resolved tokens for Almanac (design page, get_design_tokens, validate_app)
//   dist/chart-themes.js     typed chart themes (@purplestar/tokens/chart-themes)
//   dist/tokens.json         flattened, resolved tokens
// The WCAG AA contrast gate runs first; on any failure nothing is written.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { THEMES, fontFaces, type FontFile } from "./src/core.js";
// @ts-expect-error plain ESM helper shared with the standalone check
import { checkThemes } from "./scripts/check-contrast.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const read = (p: string) => JSON.parse(readFileSync(resolve(here, p), "utf8"));

type Node = Record<string, any>;
interface Flat { path: string[]; type: string; value: unknown; description: string | null; customizable: boolean }
function flatten(node: Node, prefix: string[] = [], inherited?: string, out: Flat[] = []): Flat[] {
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith("$") || !value || typeof value !== "object") continue;
    if ("$value" in value) out.push({ path: [...prefix, key], type: value.$type ?? inherited ?? "unknown", value: value.$value, description: value.$description ?? null, customizable: value.$extensions?.purplestar?.customizable === true });
    else flatten(value, [...prefix, key], value.$type ?? inherited, out);
  }
  return out;
}
const fmt = (v: unknown) => (Array.isArray(v) ? v.map((f) => (/\s/.test(String(f)) ? `"${f}"` : String(f))).join(", ") : String(v));
const cssVar = (p: string[]) => `--ps-${p.join("-")}`;
const ALIAS = /^\{([^}]+)\}$/;

// ---------- palette ----------
const base = flatten(read("tokens/base.tokens.json"));
const baseMap = new Map(base.map((t) => [t.path.join("."), t]));
const baseTokens = base.map((t) => ({ name: t.path.join("."), cssVar: cssVar(t.path), type: t.type, value: fmt(t.value), group: t.path[0], description: t.description, customizable: false }));

// ---------- themes ----------
interface ThemeToken { name: string; cssVar: string; type: string; value: string; reference: string | null; css: string; group: string; description: string | null; customizable: boolean }
function buildTheme(id: string) {
  const doc = read(`tokens/themes/${id}.tokens.json`);
  const flat = flatten(doc);
  const own = new Map(flat.map((t) => [t.path.join("."), t]));
  const res = (v: unknown, seen: string[] = []): string => {
    if (typeof v !== "string") return fmt(v);
    return v.replace(/\{([^}]+)\}/g, (_, ref: string) => {
      if (seen.includes(ref)) throw new Error(`${id}: token alias cycle ${[...seen, ref].join(" -> ")}`);
      const target = own.get(ref) ?? baseMap.get(ref);
      if (!target) throw new Error(`${id}: unknown token reference {${ref}}`);
      return res(target.value, [...seen, ref]);
    });
  };
  const tokens: ThemeToken[] = flat.map((t) => {
    const ref = typeof t.value === "string" ? ALIAS.exec(t.value)?.[1] : undefined;
    return {
      name: t.path.join("."), cssVar: cssVar(t.path), type: t.type, value: res(t.value), reference: ref ? String(t.value) : null,
      // Theme-internal aliases stay live in CSS, so an app override of e.g. surface flows into chart.surface.
      css: ref && own.has(ref) ? `var(${cssVar(own.get(ref)!.path)})` : res(t.value),
      group: t.path.length > 2 ? t.path[1] : "core", description: t.description, customizable: t.customizable,
    };
  });
  const ext = doc.$extensions.purplestar;
  const scheme = tokens.find((t) => t.name === "theme.color.scheme")?.value;
  if (scheme !== ext.scheme) throw new Error(`${id}: theme.color.scheme (${scheme}) must match $extensions.purplestar.scheme (${ext.scheme})`);
  return { id, name: ext.name as string, scheme: ext.scheme as string, darkVariant: (ext.darkVariant as string | undefined) ?? null, description: doc.$description as string, tokens };
}
const built = THEMES.map(buildTheme);
// A light theme may name a dark theme as its dark scheme (daylight -> dusk). Both are full themes, checked on their own.
for (const th of built) {
  if (!th.darkVariant) continue;
  const dark = built.find((d) => d.id === th.darkVariant);
  if (!dark) throw new Error(`${th.id}: darkVariant ${th.darkVariant} is not a theme`);
  if (th.scheme !== "light" || dark.scheme !== "dark") throw new Error(`${th.id}: darkVariant pairs a light theme with a dark one`);
}

// Every theme defines exactly the same semantic tokens.
const names = (th: (typeof built)[number]) => th.tokens.map((t) => t.name).sort().join("\n");
for (const th of built.slice(1)) {
  if (names(th) !== names(built[0])) {
    const a = new Set(built[0].tokens.map((t) => t.name)), b = new Set(th.tokens.map((t) => t.name));
    throw new Error(`${th.id} token set differs from ${built[0].id}. Missing: ${[...a].filter((n) => !b.has(n)).join(", ") || "none"}. Extra: ${[...b].filter((n) => !a.has(n)).join(", ") || "none"}.`);
  }
}

// WCAG AA gate: a failure stops the build (and therefore the release) before anything is written.
const failures: string[] = checkThemes(built);
if (failures.length) {
  for (const f of failures) console.error(`FAIL ${f}`);
  console.error(`@purplestar/tokens: ${failures.length} contrast check(s) failed; nothing was written.`);
  process.exit(1);
}

// ---------- CSS ----------
const v = (k: string) => `var(--ps-theme-${k})`;
const A2UI_MAP: Record<string, string> = {
  "--a2ui-color-background": v("background"), "--a2ui-color-on-background": v("text"),
  "--a2ui-color-surface": v("surface"), "--a2ui-color-on-surface": v("text"),
  "--a2ui-text-color": v("text"), "--a2ui-text-color-text": v("text"), "--a2ui-text-caption-color": v("text-muted"),
  "--a2ui-text-a-color": v("action-bg"),
  "--a2ui-color-primary": v("action-bg"), "--a2ui-color-primary-hover": v("action-bg-hover"), "--a2ui-color-primary-dark": v("action-bg-hover"),
  "--a2ui-color-primary-light": `color-mix(in srgb, ${v("primary")} 18%, ${v("surface")})`, "--a2ui-color-on-primary": v("action-fg"),
  "--a2ui-color-secondary": v("secondary-bg"), "--a2ui-color-secondary-hover": v("secondary-hover-bg"),
  "--a2ui-color-secondary-light": v("secondary-hover-bg"), "--a2ui-color-secondary-dark": v("secondary-hover-bg"), "--a2ui-color-on-secondary": v("secondary-fg"),
  "--a2ui-button-background": v("secondary-bg"), "--a2ui-button-border": `1px solid ${v("secondary-border")}`, "--a2ui-button-border-radius": v("corner-button"),
  "--a2ui-color-border": v("border"), "--a2ui-color-input": v("control-bg"), "--a2ui-color-on-input": v("text"),
  "--a2ui-textfield-border": `1px solid ${v("control-border")}`, "--a2ui-textfield-border-radius": v("radius"),
  "--a2ui-textfield-color-border-focus": v("focus-ring"), "--a2ui-textfield-color-error": v("danger"),
  "--a2ui-checkbox-border": `1px solid ${v("control-border")}`, "--a2ui-checkbox-color-error": v("danger"),
  "--a2ui-choicepicker-chip-border": `1px solid ${v("control-border")}`, "--a2ui-choicepicker-chip-background": v("control-bg"),
  "--a2ui-choicepicker-chip-background-selected": v("status-highlight"), "--a2ui-choicepicker-chip-border-radius": v("corner-chip"),
  "--a2ui-choicepicker-color-error": v("danger"), "--a2ui-datetimeinput-color-error": v("danger"),
  "--a2ui-slider-color-error": v("danger"), "--a2ui-slider-thumb-color": v("control-accent"),
  "--a2ui-card-border-radius": v("corner-card"), "--a2ui-card-box-shadow": v("shadow-card"),
  "--a2ui-modal-box-shadow": v("shadow-pop"), "--a2ui-modal-backdrop-bg": v("color-scrim"), "--a2ui-border-radius": v("radius"),
  "--a2ui-spacing-m": v("density"), "--a2ui-spacing-xs": `calc(${v("density")} * 0.25)`, "--a2ui-spacing-s": `calc(${v("density")} * 0.5)`,
  "--a2ui-spacing-l": `calc(${v("density")} * 2)`, "--a2ui-spacing-xl": `calc(${v("density")} * 3)`,
  "--a2ui-font-size-m": v("font-size"), "--a2ui-font-family-title": v("type-family-display"), "--a2ui-font-family-monospace": v("type-family-mono"),
};

/** Short alias names, defined from the semantic tokens. Documented in README.md. */
export const ALIASES: Record<string, string> = {
  "--ps-color-bg": v("background"), "--ps-color-surface": v("surface"), "--ps-color-surface-2": v("surface-muted"),
  "--ps-color-text": v("text"), "--ps-color-text-muted": v("text-muted"), "--ps-color-border": v("border"),
  "--ps-color-accent": v("action-bg"), "--ps-color-accent-contrast": v("action-fg"),
  "--ps-color-accent-soft": `color-mix(in srgb, ${v("action-bg")} 14%, ${v("surface")})`,
  "--ps-color-success": v("status-positive"), "--ps-color-warning": v("status-warning"), "--ps-color-danger": v("danger"),
  "--ps-color-focus": v("focus-ring"), "--ps-color-placeholder-bg": v("color-surface-alt"), "--ps-color-placeholder-text": v("status-warning"),
  "--ps-color-bar": v("header-bg"), "--ps-color-bar-text": v("header-text"),
  "--ps-font-family-base": v("type-family-body"), "--ps-font-family-mono": v("type-family-mono"),
  "--ps-font-size-sm": v("type-size-small"), "--ps-font-size-md": v("font-size"),
  "--ps-font-size-lg": `calc(${v("font-size")} * 1.25)`, "--ps-font-size-xl": `calc(${v("font-size")} * 1.7)`,
  "--ps-font-weight-regular": "400", "--ps-font-weight-bold": "600",
  "--ps-radius-sm": `calc(${v("radius")} / 2)`, "--ps-radius-md": v("radius"), "--ps-radius-lg": v("corner-card"), "--ps-radius-pill": "999px",
  "--ps-space-1": `calc(${v("density")} * 0.5)`, "--ps-space-2": v("density"), "--ps-space-3": `calc(${v("density")} * 1.5)`,
  "--ps-space-4": `calc(${v("density")} * 2)`, "--ps-space-5": `calc(${v("density")} * 3)`, "--ps-space-6": `calc(${v("density")} * 4)`,
  "--ps-density-control-height": v("sizing-control-height"), "--ps-density-row-padding": v("sizing-cell-pad"),
  "--ps-density-gap": `calc(${v("density")} * 1.5)`,
};
// Every alias in tokens/aliases.source.json must have a mapping.
{
  const v1 = flatten(read("tokens/aliases.source.json")).map((t) => cssVar(t.path));
  const missing = v1.filter((n) => !(n in ALIASES));
  if (missing.length) throw new Error(`aliases miss ${missing.join(", ")}`);
}

const selector = (id: string) => (id === "helix" ? `:root, .ps-theme-helix, [data-ps-theme="helix"]` : `.ps-theme-${id}, [data-ps-theme="${id}"]`);
const themed = built.map((th) => `.ps-theme-${th.id}`).join(", ");
let themesCss = `/* @purplestar/tokens: generated by build.ts. Do not edit. */\n:root {\n${baseTokens.map((t) => `  ${t.cssVar}: ${t.value};`).join("\n")}\n}\n`;
for (const th of built) {
  themesCss += `\n${selector(th.id)} {\n  color-scheme: ${th.scheme};\n`;
  for (const t of th.tokens) themesCss += `  ${t.cssVar}: ${t.css};\n`;
  for (const [a2, val] of Object.entries(A2UI_MAP)) themesCss += `  ${a2}: ${val};\n`;
  for (const t of th.tokens.filter((x) => x.group === "chart")) themesCss += `  --chart-${t.name.slice("theme.chart.".length)}: var(${t.cssVar});\n`;
  themesCss += `}\n`;
}
// Dark schemes: a page sets data-ps-scheme="dark" or "light" on <html>; without it the system setting decides. The
// light theme's class keeps working, so surfaces and chat swap look without being rebuilt.
const varsOf = (th: (typeof built)[number]) => `  color-scheme: ${th.scheme};\n${th.tokens.map((t) => `  ${t.cssVar}: ${t.css};`).join("\n")}\n`;
for (const th of built.filter((x) => x.darkVariant)) {
  const dark = built.find((d) => d.id === th.darkVariant)!;
  const sel = (root: string) => `${root} :is(.ps-theme-${th.id}, [data-ps-theme="${th.id}"]), ${root} body[data-ps-theme="${th.id}"]`;
  themesCss += `\n/* ${th.id} in dark mode uses ${dark.id} */\n${sel(`:root[data-ps-scheme="dark"]`)} {\n${varsOf(dark)}}\n`;
  themesCss += `@media (prefers-color-scheme: dark) {\n${sel(`:root:not([data-ps-scheme="light"])`)} {\n${varsOf(dark)}}\n}\n`;
}
themesCss += `\n${themed}, [data-ps-theme] {\n  background: var(--ps-theme-background);\n  color: var(--ps-theme-text);\n  font-family: var(--ps-theme-type-family-body);\n  font-size: var(--ps-theme-font-size);\n}\n`;
themesCss += `\n:where(${themed}, [data-ps-theme]) :focus-visible {\n  outline: var(--ps-theme-focus-width) solid var(--ps-theme-focus-ring);\n  outline-offset: var(--ps-theme-focus-offset);\n}\n`;

const aliasCss = `/* @purplestar/tokens aliases: short variable names, defined from the semantic tokens. Generated. */\n:root, ${themed}, [data-ps-theme] {\n${Object.entries(ALIASES).map(([k, val]) => `  ${k}: ${val};`).join("\n")}\n}\n`;

// ---------- fonts ----------
const FONT_PACKAGES: Record<string, { pkg: string; weights: number[] }> = {
  Inter: { pkg: "@fontsource/inter", weights: [400, 600, 700] },
  Antonio: { pkg: "@fontsource/antonio", weights: [400, 700] },
  "JetBrains Mono": { pkg: "@fontsource/jetbrains-mono", weights: [400, 600] },
  "IBM Plex Sans Condensed": { pkg: "@fontsource/ibm-plex-sans-condensed", weights: [400, 600, 700] },
  Manrope: { pkg: "@fontsource/manrope", weights: [600, 700, 800] },
};
rmSync(resolve(here, "dist"), { recursive: true, force: true });
mkdirSync(resolve(here, "dist/css"), { recursive: true });
mkdirSync(resolve(here, "dist/fonts"), { recursive: true });
const fontFiles: FontFile[] = [];
for (const [family, { pkg, weights }] of Object.entries(FONT_PACKAGES)) {
  const pkgDir = dirname(require.resolve(`${pkg}/package.json`));
  const slug = pkg.replace("@fontsource/", "");
  for (const weight of weights) {
    const file = `${slug}-latin-${weight}-normal.woff2`;
    copyFileSync(resolve(pkgDir, "files", file), resolve(here, "dist/fonts", file));
    fontFiles.push({ family, weight, file });
  }
  // The OFL requires the licence to travel with the font files.
  copyFileSync(resolve(pkgDir, "LICENSE"), resolve(here, "dist/fonts", `${slug}-LICENSE.txt`));
}
const familiesOf = (th: (typeof built)[number]) => new Set(th.tokens.filter((t) => t.name.startsWith("theme.type.family")).flatMap((t) => t.value.split(",").map((s) => s.trim().replace(/^"|"$/g, ""))));
const facesFor = (fams: Set<string>) => fontFaces(fontFiles.filter((f) => fams.has(f.family)), "../fonts/");

// ---------- write ----------
const header = `/* @purplestar/tokens ${read("package.json").version}. Generated; do not edit. */\n`;
writeFileSync(resolve(here, "dist/css/themes.css"), themesCss);
writeFileSync(resolve(here, "dist/css/aliases.css"), aliasCss);
writeFileSync(resolve(here, "dist/css/fonts.css"), header + fontFaces(fontFiles, "../fonts/"));
for (const th of built) {
  // Per-theme file: palette, every theme's variables (so nested theme switches work), this theme's fonts, aliases.
  writeFileSync(resolve(here, `dist/css/${th.id}.css`), header + facesFor(familiesOf(th)) + themesCss + aliasCss);
  writeFileSync(resolve(here, `dist/css/${th.id}-vars.css`), header + themesCss + aliasCss);
}
writeFileSync(resolve(here, "dist/css/all.css"), header + fontFaces(fontFiles, "../fonts/") + themesCss + aliasCss);

const version = read("package.json").version;
const themesOut = built.map(({ tokens, ...th }) => ({ ...th, tokens: tokens.map(({ css: _css, ...t }) => t) }));
writeFileSync(resolve(here, "dist/tokens.json"), JSON.stringify({ version, base: baseTokens, themes: themesOut }, null, 2) + "\n");

const chartThemes = Object.fromEntries(built.map((th) => [th.id, Object.fromEntries(th.tokens.filter((t) => t.group === "chart").map((t) => [`chart-${t.name.slice("theme.chart.".length)}`, t.value]))]));
const chartKeys = Object.keys(chartThemes.helix);
writeFileSync(resolve(here, "dist/chart-themes.js"), `// Generated. Do not edit.\nexport const CHART_THEME_IDS = ${JSON.stringify(THEMES)};\nexport const CHART_THEMES = ${JSON.stringify(chartThemes, null, 2)};\n`);
writeFileSync(resolve(here, "dist/chart-themes.d.ts"), `// Generated. Do not edit.\nexport type ChartThemeId = ${THEMES.map((t) => JSON.stringify(t)).join(" | ")};\nexport declare const CHART_THEME_IDS: readonly ChartThemeId[];\nexport interface ChartTheme {\n${chartKeys.map((k) => `  ${JSON.stringify(k)}: string;`).join("\n")}\n}\nexport declare const CHART_THEMES: Record<ChartThemeId, ChartTheme>;\n`);

// Almanac's view: per theme, the semantic tokens (customizable ones may be overridden by apps).
const resolved = Object.fromEntries(built.map((th) => [th.id, th.tokens.map((t) => ({ name: t.name, cssVar: t.cssVar, type: t.type, value: t.value, group: t.group, description: t.description, customizable: t.customizable, overriddenByTheme: true }))]));
const meta = Object.fromEntries(built.map((th) => [th.id, { name: th.name, scheme: th.scheme, darkVariant: th.darkVariant, description: th.description }]));
writeFileSync(resolve(here, "dist/index.js"),
  `export const TOKENS_VERSION = ${JSON.stringify(version)};\nexport const THEMES = ${JSON.stringify(THEMES)};\nexport const THEME_META = ${JSON.stringify(meta)};\n` +
  `export const base = ${JSON.stringify(baseTokens)};\nexport const tokens = ${JSON.stringify(resolved)};\nexport const ALIASES = ${JSON.stringify(ALIASES)};\n` +
  `export { CHART_THEMES, CHART_THEME_IDS } from "./chart-themes.js";\n` +
  `export const cssVar = (name) => "var(--ps-" + name.replace(/\\./g, "-") + ")";\n`);
writeFileSync(resolve(here, "dist/index.d.ts"),
  `export type Theme = ${THEMES.map((t) => JSON.stringify(t)).join(" | ")};\n` +
  `export interface ResolvedToken { name: string; cssVar: string; type: string; value: string; group: string; description: string | null; customizable: boolean; overriddenByTheme: boolean }\n` +
  `export interface BaseToken { name: string; cssVar: string; type: string; value: string; group: string; description: string | null; customizable: false }\n` +
  `export declare const TOKENS_VERSION: string;\nexport declare const THEMES: Theme[];\n` +
  `export declare const THEME_META: Record<Theme, { name: string; scheme: "light" | "dark"; darkVariant: Theme | null; description: string }>;\n` +
  `export declare const base: BaseToken[];\nexport declare const tokens: Record<Theme, ResolvedToken[]>;\nexport declare const ALIASES: Record<string, string>;\n` +
  `export { CHART_THEMES, CHART_THEME_IDS, type ChartTheme, type ChartThemeId } from "./chart-themes.js";\n` +
  `export declare const cssVar: (name: string) => string;\n`);
console.log(`[tokens] ${version}: ${baseTokens.length} palette tokens, ${built.length} themes x ${built[0].tokens.length} semantic tokens, ${fontFiles.length} font files, contrast OK`);
