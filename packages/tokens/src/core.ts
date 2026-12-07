// Shared by the build and by Almanac.
export const THEMES = ["helix", "command-center", "classic", "proposal", "daylight", "dusk"] as const;
export type Theme = (typeof THEMES)[number];

export interface FontFile { family: string; weight: number; file: string }

/** @font-face rules for font files that ship with the package. `base` is the path from the CSS file to them. */
export function fontFaces(files: FontFile[], base: string): string {
  return files.map((f) =>
    `@font-face {\n  font-family: "${f.family}";\n  font-style: normal;\n  font-weight: ${f.weight};\n  font-display: swap;\n  src: url("${base}${f.file}") format("woff2");\n}\n`,
  ).join("");
}
