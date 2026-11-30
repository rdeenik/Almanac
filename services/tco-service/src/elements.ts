// TCO parts this service OWNS and hands to a host surface (today the quote service's Quote Builder dialog). The host
// places the returned components in its own surface and merges `dataModel` at its root. Ids are prefixed, so several
// fragments can live in one surface.
//  - "picker": competitor vendor and model. A quote-tool control: never for customers. It sends the HOST's action
//              (e.g. quote.setCompetitor { quoteId, vendor, model }), so the host refetches the parts.
//  - "chart":  the stacked-bar chart, an A2UI Image whose url is an SVG data: URI themed from tokens (see chart.ts).
//  - "view":   headline figures (StatRow) and the cost breakdown (DataTable) with the saving.
// Which consumer gets which parts is the host's decision; customers never get the picker (enforced here too).
import type { A2uiComponent, Persona } from "@purplestar/contracts";
import { COMPETITORS, tco, type Tco } from "./tco.js";
import { chartAlt, chartDataUri, renderTcoChartSvg, type ChartThemeId } from "./chart.js";

export type PartName = "picker" | "chart" | "view";
export interface Pick { vendor: string; model: string }

export interface ElementsRequest {
  prefix: string;
  quoteId: string;
  parts: PartName[];
  actionName: string;
  locked: boolean;
  theme: ChartThemeId;
  capacityTb: number;
  termMonths: number;
  /** The caller's own price for the quote's term (net, partner or customer price). */
  ownTotal: number;
  pick: Pick;
}
export interface Elements {
  /** Component ids to place, by part; `note` is the caption to put under them. */
  roots: Partial<Record<PartName | "note", string>>;
  components: A2uiComponent[];
  /** Merge at the surface root: the parts bind to /<prefix>. */
  dataModel: Record<string, Record<string, unknown>>;
}

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function buildElements(req: ElementsRequest, persona: Persona): Elements {
  const p = req.prefix;
  const path = (k: string) => ({ "@path": `/${p}/${k}` });
  const t: Tco = tco(req.capacityTb, req.termMonths, req.ownTotal, req.pick.model);
  const parts = persona === "customer" ? req.parts.filter((x) => x !== "picker") : req.parts;
  const roots: Elements["roots"] = {};
  const components: A2uiComponent[] = [];
  const data: Record<string, unknown> = {};

  if (parts.includes("picker")) {
    roots.picker = `${p}_picker`;
    const action = { event: { name: req.actionName, context: { quoteId: req.quoteId, vendor: path("vendor"), model: path("model") } } };
    const models = COMPETITORS.find((c) => c.vendor === req.pick.vendor)?.models ?? [];
    components.push(
      { id: `${p}_picker`, component: "Grid", columns: "1fr 1fr", gap: "sm", children: [`${p}_vendor`, `${p}_model`] },
      { id: `${p}_vendor`, component: "ChoicePicker", label: "Compare against", display: "select", options: COMPETITORS.map((c) => ({ value: c.vendor, label: c.vendor })), value: path("vendor"), disabled: req.locked, ...(req.locked ? {} : { action }) },
      { id: `${p}_model`, component: "ChoicePicker", label: "Model", display: "select", options: models.map((m) => ({ value: m, label: m })), value: path("model"), disabled: req.locked, ...(req.locked ? {} : { action }) },
    );
    Object.assign(data, { vendor: [req.pick.vendor], model: [req.pick.model] });
  }
  if (parts.includes("chart")) {
    roots.chart = `${p}_chart`;
    components.push({ id: `${p}_chart`, component: "Image", url: path("chart"), description: chartAlt(t, req.pick.model), fit: "contain" });
    data.chart = chartDataUri(renderTcoChartSvg(t, req.pick.model, req.theme));
  }
  if (parts.includes("view")) {
    roots.view = `${p}_view`;
    components.push(
      { id: `${p}_view`, component: "Column", children: [`${p}_figures`, `${p}_table`] },
      { id: `${p}_figures`, component: "StatRow", stats: path("figures") },
      { id: `${p}_table`, component: "DataTable", dense: true, columns: [{ key: "item", label: "Cost" }, { key: "ours", label: "PurpleStar", align: "end" }, { key: "theirs", label: req.pick.model, align: "end" }], rows: path("rows") },
    );
    Object.assign(data, {
      figures: [{ label: "PurpleStar, 5 years", value: usd(t.ours) }, { label: `${req.pick.model}, 5 years`, value: usd(t.theirs) }, { label: "Estimated saving", value: usd(t.saving), trend: t.saving >= 0 ? "up" : "down" }],
      rows: [...t.rows.map((r, i) => ({ id: `r${i}`, cells: { item: r.item, ours: usd(r.ours), theirs: usd(r.theirs) } })), { id: "total", cells: { item: "Total, 5 years", ours: usd(t.ours), theirs: usd(t.theirs) } }],
    });
  }
  if (Object.keys(roots).length) {
    roots.note = `${p}_note`;
    components.push({ id: `${p}_note`, component: "Text", variant: "caption", text: "What-if comparison with illustrative assumptions. Not a commitment." });
  }
  return { roots, components, dataModel: { [p]: data } };
}
