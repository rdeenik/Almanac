// Builds DTCG token files into CSS variables per theme, plus a JS module with the resolved tokens.
// Each theme's CSS also declares @font-face rules for its base typeface. The font files ship inside this
// package (dist/fonts), so apps get them by installing it. Nothing loads fonts from a CDN at runtime.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { flatten, THEMES, toCss, fontFaces, type FontFile } from "./src/core.js";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const read = (n: string) => JSON.parse(readFileSync(resolve(here, "tokens", `${n}.json`), "utf8"));
const base = read("base");

/** Typeface family name -> @fontsource package. Latin subset, regular (400) and bold (600, font.weight-bold). */
const FONT_PACKAGES: Record<string, string> = { Inter: "@fontsource/inter", "IBM Plex Sans": "@fontsource/ibm-plex-sans", "DM Sans": "@fontsource/dm-sans" };
const WEIGHTS = [400, 600];

rmSync(resolve(here, "dist"), { recursive: true, force: true });
mkdirSync(resolve(here, "dist/css"), { recursive: true });
mkdirSync(resolve(here, "dist/fonts"), { recursive: true });
const copied = new Map<string, FontFile[]>();
function filesFor(family: string): FontFile[] {
  if (copied.has(family)) return copied.get(family)!;
  const pkg = FONT_PACKAGES[family];
  if (!pkg) return [];
  const pkgDir = dirname(require.resolve(`${pkg}/package.json`));
  const slug = pkg.replace("@fontsource/", "");
  const files = WEIGHTS.map((weight) => {
    const file = `${slug}-latin-${weight}-normal.woff2`;
    copyFileSync(resolve(pkgDir, "files", file), resolve(here, "dist/fonts", file));
    return { family, weight, file };
  });
  // The OFL requires the license to travel with the font files.
  copyFileSync(resolve(pkgDir, "LICENSE"), resolve(here, "dist/fonts", `${slug}-LICENSE.txt`));
  copied.set(family, files);
  return files;
}

const all: string[] = [];
const faces = new Set<string>();
const resolved: Record<string, ReturnType<typeof flatten>> = {};
for (const theme of THEMES) {
  const tokens = flatten(base, read(theme));
  resolved[theme] = tokens;
  const family = tokens.find((t) => t.name === "font.family-base")!.value.split(",")[0].trim().replace(/^"|"$/g, "");
  const face = fontFaces(filesFor(family), "../fonts/");
  const css = toCss(theme, tokens);
  writeFileSync(resolve(here, `dist/css/${theme}.css`), face + css);
  // Variables only, for pages that load their own fonts (or don't need them, like the admin).
  writeFileSync(resolve(here, `dist/css/${theme}-vars.css`), css);
  if (face) faces.add(face);
  all.push(css);
}
writeFileSync(resolve(here, "dist/css/all.css"), [...faces].join("") + all.join("\n"));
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
