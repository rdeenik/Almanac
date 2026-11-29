// Shared by the build and by Almanac (get_design_tokens, validate_app).
export const THEMES = ["helix", "command-center", "pure1"] as const;
export type Theme = (typeof THEMES)[number];

type DtcgNode = { $type?: string; $value?: unknown; $extensions?: { everpure?: { customizable?: boolean } }; [k: string]: unknown };
export interface ResolvedToken { name: string; cssVar: string; type: string; value: string; customizable: boolean; overriddenByTheme: boolean }

function walk(node: DtcgNode, path: string[], out: Map<string, { type: string; value: unknown; customizable: boolean }>) {
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith("$") || typeof v !== "object" || v === null) continue;
    const child = v as DtcgNode;
    if ("$value" in child) out.set([...path, k].join("."), { type: child.$type ?? "string", value: child.$value, customizable: !!child.$extensions?.everpure?.customizable });
    else walk(child, [...path, k], out);
  }
}

const fmt = (type: string, v: unknown) =>
  Array.isArray(v) ? v.map((s) => (/\s/.test(String(s)) ? `"${s}"` : String(s))).join(", ") : String(v);

/** Base tokens with theme overrides applied. A theme may only change existing tokens. */
export function flatten(base: DtcgNode, theme: DtcgNode): ResolvedToken[] {
  const b = new Map(); walk(base, [], b);
  const t = new Map(); walk(theme, [], t);
  for (const k of t.keys()) if (!b.has(k)) throw new Error(`theme defines unknown token ${k}`);
  return [...b.entries()].map(([name, bv]) => {
    const tv = t.get(name);
    const v = tv ?? bv;
    return { name, cssVar: `--ep-${name.replace(/\./g, "-")}`, type: v.type, value: fmt(v.type, v.value), customizable: bv.customizable, overriddenByTheme: !!tv };
  });
}

export interface FontFile { family: string; weight: number; file: string }

/** @font-face rules for font files that ship with the package. `base` is the path from the CSS file to them. */
export function fontFaces(files: FontFile[], base: string): string {
  return files.map((f) =>
    `@font-face {\n  font-family: "${f.family}";\n  font-style: normal;\n  font-weight: ${f.weight};\n  font-display: swap;\n  src: url("${base}${f.file}") format("woff2");\n}\n`,
  ).join("");
}

export function toCss(theme: string, tokens: ResolvedToken[]): string {
  const body = tokens.map((t) => `  ${t.cssVar}: ${t.value};`).join("\n");
  return `/* @everpure/tokens theme ${theme}. Generated; do not edit. */\n[data-ep-theme="${theme}"] {\n${body}\n  color-scheme: ${theme === "command-center" ? "dark" : "light"};\n}\n`;
}
