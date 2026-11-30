// The TCO chart, owned by the TCO service: two stacked horizontal bars (PurpleStar and the competitor), labelled segments,
// totals at the bar ends and a legend. Self-contained SVG: no scripts, external fonts or images.
//
// The service decides the content (numbers, labels, structure); the look comes from @purplestar/tokens: each theme's
// generated `chart` group (series colors, surface, text, fonts, radii, bar sizes). The caller names a theme by id; the id
// is checked against the token-generated whitelist, so no CSS ever comes from a caller. The SVG travels as a data: URI
// in an A2UI Image (see elements.ts), so the browser fetches nothing and no service URL reaches it. Customer-safe: TCO
// numbers only, never margin or discount.
import { CHART_THEMES, CHART_THEME_IDS, type ChartThemeId } from "@purplestar/tokens/chart-themes";
import type { Tco } from "./tco.js";

export { CHART_THEME_IDS, type ChartThemeId };
export const isChartTheme = (v: unknown): v is ChartThemeId => typeof v === "string" && (CHART_THEME_IDS as readonly string[]).includes(v);

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const px = (v: string | undefined, fallback: number) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : fallback; };
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** Long competitor names wrap onto short lines in the label column. */
function wrap(label: string): string[] {
  const lines: string[] = [];
  for (const w of label.split(" ")) {
    const cur = lines[lines.length - 1];
    if (cur !== undefined && `${cur} ${w}`.length <= 20) lines[lines.length - 1] = `${cur} ${w}`;
    else lines.push(w);
  }
  return lines;
}

export function renderTcoChartSvg(t: Tco, competitor: string, theme: ChartThemeId): string {
  const v = CHART_THEMES[theme];
  const barH = px(v["chart-bar-height"], 44), spacing = px(v["chart-bar-spacing"], 34), sw = px(v["chart-swatch-size"], 12), swH = px(v["chart-swatch-height"], 12);
  const W = 880, left = 210, right = 120, top = 36;
  const y1 = top, y2 = top + barH + spacing, legendY = y2 + barH + 44, H = legendY + 46;
  const max = Math.max(t.ours, t.theirs, 1);
  const scale = (W - left - right) / max;
  const series = (i: number, comp: boolean) => v[`chart-${comp ? "competitor-" : ""}series-${i + 1}` as keyof typeof v];
  const contrast = (i: number, comp: boolean) => v[`chart-${comp ? "competitor-" : ""}series-${i + 1}-contrast` as keyof typeof v];
  const style = `
.tc{font-family:${v["chart-font"]}}
.lbl{font:600 15px ${v["chart-font-display"]};fill:${v["chart-text"]};text-transform:${v["chart-label-transform"]};font-style:${v["chart-label-style"]};letter-spacing:${v["chart-label-tracking"]}}
.tot{font:600 17px ${v["chart-font-display"]};fill:${v["chart-text"]}}
.tot-ours{fill:${v["chart-emphasis"]}}
.seg-label{font:600 11px ${v["chart-font"]}}
.leg{font:12px ${v["chart-font"]};fill:${v["chart-text-muted"]}}
.seg{stroke:${v["chart-surface"]};stroke-width:${v["chart-segment-gap"]}}`;

  const bar = (key: "ours" | "theirs", label: string, y: number) => {
    const comp = key === "theirs";
    const total = key === "ours" ? t.ours : t.theirs;
    const barW = total * scale;
    let x = left;
    const segs = t.rows.map((r, i) => {
      const val = r[key];
      const w = val * scale;
      if (w <= 0.5) return "";
      const rect = `<rect class="seg" fill="${series(i, comp)}" x="${x.toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${barH}"><title>${esc(r.item)}: ${usd(val)}</title></rect>${w > 74 ? `<text class="seg-label" fill="${contrast(i, comp)}" x="${(x + w / 2).toFixed(1)}" y="${y + barH / 2 + 4}" text-anchor="middle" aria-hidden="true">${usd(val)}</text>` : ""}`;
      x += w;
      return rect;
    }).join("");
    const lines = wrap(label);
    const text = lines.length > 1
      ? `<text class="lbl" x="${left - 16}" y="${y + barH / 2 - 2}" text-anchor="end">${lines.map((l, i) => `<tspan x="${left - 16}" dy="${i ? 16 : 0}">${esc(l)}</tspan>`).join("")}</text>`
      : `<text class="lbl" x="${left - 16}" y="${y + barH / 2 + 5}" text-anchor="end">${esc(label)}</text>`;
    return `${text}<clipPath id="clip-${key}"><rect x="${left}" y="${y}" width="${barW.toFixed(1)}" height="${barH}" rx="${px(v["chart-bar-radius"], 8)}"/></clipPath><g clip-path="url(#clip-${key})">${segs}</g><text class="tot tot-${key}" x="${(left + barW + 12).toFixed(1)}" y="${y + barH / 2 + 6}">${usd(total)}</text>`;
  };
  const legend = t.rows.map((r, i) => `<g transform="translate(${20 + (i % 3) * 280},${legendY + Math.floor(i / 3) * 24})"><rect fill="${series(i, false)}" width="${sw}" height="${swH}" y="${-swH / 2 - 4}" rx="2"/><rect fill="${series(i, true)}" width="${sw}" height="${swH}" x="${sw + 3}" y="${-swH / 2 - 4}" rx="2"/><text class="leg" x="${2 * sw + 10}">${esc(r.item)}</text></g>`).join("");
  const desc = `Five-year total cost of ownership. PurpleStar ${usd(t.ours)}, ${competitor} ${usd(t.theirs)}. Estimated saving ${usd(t.saving)}. Illustrative comparison.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="tc" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(desc)}"><style>${style}</style><rect width="${W}" height="${H}" rx="${px(v["chart-radius"], 12)}" fill="${v["chart-surface"]}"/><line stroke="${v["chart-grid"]}" x1="${left}" y1="${y1 - 14}" x2="${left}" y2="${y2 + barH + 14}"/><line stroke="${v["chart-grid"]}" x1="20" y1="${legendY - 26}" x2="${W - 20}" y2="${legendY - 26}"/>${bar("ours", "PurpleStar", y1)}${bar("theirs", competitor, y2)}${legend}</svg>`;
}

/** The chart as a data: URI for an A2UI Image (base64, so no character needs escaping in the URL). */
export function chartDataUri(svg: string) {
  let bin = "";
  for (const b of new TextEncoder().encode(svg)) bin += String.fromCharCode(b);
  return `data:image/svg+xml;base64,${btoa(bin)}`;
}
export const chartAlt = (t: Tco, competitor: string) => `Five-year TCO, illustrative: PurpleStar ${usd(t.ours)} compared with ${competitor} ${usd(t.theirs)}, an estimated saving of ${usd(t.saving)}.`;
