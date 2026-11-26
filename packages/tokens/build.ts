// Builds DTCG token files into CSS variables per theme, plus a JS module with the resolved tokens.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { flatten, THEMES, toCss } from "./src/core.js";

const here = dirname(fileURLToPath(import.meta.url));
const read = (n: string) => JSON.parse(readFileSync(resolve(here, "tokens", `${n}.json`), "utf8"));
const base = read("base");
mkdirSync(resolve(here, "dist/css"), { recursive: true });
const all: string[] = [];
const resolved: Record<string, ReturnType<typeof flatten>> = {};
for (const theme of THEMES) {
  const tokens = flatten(base, read(theme));
  resolved[theme] = tokens;
  const css = toCss(theme, tokens);
  writeFileSync(resolve(here, `dist/css/${theme}.css`), css);
  all.push(css);
}
writeFileSync(resolve(here, "dist/css/all.css"), all.join("\n"));
const version = JSON.parse(readFileSync(resolve(here, "package.json"), "utf8")).version;
writeFileSync(
  resolve(here, "dist/index.js"),
  `export const TOKENS_VERSION = ${JSON.stringify(version)};\nexport const THEMES = ${JSON.stringify(THEMES)};\nexport const tokens = ${JSON.stringify(resolved, null, 1)};\n` +
    `export const cssVar = (name) => "var(--ep-" + name.replace(/\\./g, "-") + ")";\n`,
);
writeFileSync(
  resolve(here, "dist/index.d.ts"),
  `export type Theme = ${THEMES.map((t) => JSON.stringify(t)).join(" | ")};\nexport interface ResolvedToken { name: string; cssVar: string; type: string; value: string; customizable: boolean; overriddenByTheme: boolean }\n` +
    `export declare const TOKENS_VERSION: string;\nexport declare const THEMES: Theme[];\nexport declare const tokens: Record<Theme, ResolvedToken[]>;\nexport declare const cssVar: (name: string) => string;\n`,
);
console.log(`[tokens] built ${THEMES.length} themes`);
