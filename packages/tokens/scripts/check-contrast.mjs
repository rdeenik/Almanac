// WCAG AA contrast check over every theme, ported from the A2UI prototype's check-contrast.mjs
// and adapted to the registry token names. Text pairs need 4.5:1, control boundaries and focus 3:1,
// chart labels 4.5:1 on their segment and segments 3:1 on the chart surface.
//
// Used by scripts/build.mjs (a failure stops the build and the release) and runnable on its own:
//   node scripts/check-contrast.mjs        # checks dist/tokens.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const hex = (h) => {
  if (!/^#[0-9a-f]{6}$/i.test(h ?? "")) throw new Error(`expected an opaque #rrggbb color, got ${h}`);
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
};
const lum = (h) => {
  const [r, g, b] = hex(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const BACKGROUNDS = ["background", "surface", "surface-muted", "color.surface-alt"];
// [foreground, background, minimum ratio]
const PAIRS = [
  // Body and muted text on every surface.
  ...BACKGROUNDS.flatMap((bg) => [["text", bg, 4.5], ["text-muted", bg, 4.5]]),
  // Filled primary buttons, links and status text.
  ["action.fg", "action.bg", 4.5], ["action.fg", "action.bg-hover", 4.5],
  ["action.bg", "surface", 4.5], ["action.bg", "background", 4.5],
  ["danger", "surface", 4.5], ["danger", "background", 4.5],
  ["status.positive", "surface", 4.5], ["status.warning", "surface", 4.5],
  ["text", "status.highlight", 4.5],
  // Header and navigation.
  ["header.text", "header.bg", 4.5], ["nav.text", "nav.bg", 4.5],
  // Secondary (outline) buttons: label, hover label and the edge that shows the control.
  ["secondary.fg", "secondary.bg", 4.5], ["secondary.fg", "secondary.hover-bg", 4.5],
  ["secondary.border", "secondary.bg", 3], ["secondary.border", "background", 3], ["secondary.border", "surface", 3],
  // Inputs, chips, checkboxes and radios.
  ["text", "control.bg", 4.5], ["control.border", "control.bg", 3],
  ["control.border", "surface", 3], ["control.border", "background", 3],
  ["control.accent", "surface", 3], ["control.accent", "color.surface-alt", 3], ["control.accent", "control.bg", 3],
  ["color.border-strong", "surface", 3], ["color.border-strong", "background", 3],
  // Focus ring against everything it can sit on.
  ["focus.ring", "background", 3], ["focus.ring", "surface", 3], ["focus.ring", "secondary.bg", 3], ["focus.ring", "control.bg", 3],
];

/** Returns human-readable failures for the built themes ({ id, tokens: [{ name, value }] }). */
export function checkThemes(themes) {
  const failures = [];
  for (const th of themes) {
    const map = new Map(th.tokens.map((t) => [t.name.replace(/^theme\./, ""), t.value]));
    const v = (k) => {
      if (!map.has(k)) throw new Error(`${th.id}: missing token theme.${k}`);
      return map.get(k);
    };
    const check = (fg, bg, min, what = `${fg} on ${bg}`) => {
      const r = ratio(v(fg), v(bg));
      if (r < min) failures.push(`${th.id}: ${what} = ${r.toFixed(2)} (< ${min})`);
    };
    for (const [fg, bg, min] of PAIRS) check(fg, bg, min);

    // Chart: PurpleStar series are the highlighted family and must stay distinguishable; the comparison target's
    // series are muted tones that step in lightness. Values are printed on segments, so labels need 4.5:1.
    for (const k of ["chart.text", "chart.text-muted", "chart.emphasis"]) check(k, "chart.surface", 4.5);
    for (const [fam, minGap] of [["series", 45], ["competitor-series", 0]]) {
      for (let i = 1; i <= 5; i++) {
        check(`chart.${fam}-${i}-contrast`, `chart.${fam}-${i}`, 4.5, `chart label on segment ${fam}-${i}`);
        check(`chart.${fam}-${i}`, "chart.surface", 3, `chart segment ${fam}-${i} on chart.surface`);
        if (minGap) {
          for (let j = i + 1; j <= 5; j++) {
            const a = hex(v(`chart.${fam}-${i}`));
            const b = hex(v(`chart.${fam}-${j}`));
            const d = Math.hypot(...a.map((x, k) => x - b[k]));
            if (d < minGap) failures.push(`${th.id}: chart ${fam} ${i} and ${j} too similar (${d.toFixed(0)} < ${minGap})`);
          }
        } else if (i > 1) {
          const r = ratio(v(`chart.${fam}-${i}`), v(`chart.${fam}-${i - 1}`));
          if (r < 1.2) failures.push(`${th.id}: chart ${fam} ${i - 1} and ${i} step too small (${r.toFixed(2)} < 1.2)`);
        }
      }
    }
    // The comparison target must read as muted next to PurpleStar: less color on average.
    const sat = (h) => { const [r, g, b] = hex(h); return Math.max(r, g, b) - Math.min(r, g, b); };
    const avg = (fam) => [1, 2, 3, 4, 5].reduce((a, i) => a + sat(v(`chart.${fam}-${i}`)), 0) / 5;
    if (avg("competitor-series") >= avg("series")) failures.push(`${th.id}: chart competitor series are not more muted than the brand series`);
  }
  return failures;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const doc = JSON.parse(fs.readFileSync(path.join(root, "dist/tokens.json"), "utf8"));
  const failures = checkThemes(doc.themes);
  for (const f of failures) console.error(`FAIL ${f}`);
  if (failures.length) process.exit(1);
  console.log(`OK: ${doc.themes.map((t) => t.id).join(", ")} meet WCAG AA`);
}
