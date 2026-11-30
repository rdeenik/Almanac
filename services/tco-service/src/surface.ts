// The TCO comparison surface on catalog sales/v2: a competitor picker (not for customers), a breakdown table and
// headline figures. All numbers come from tco.ts; apps only render.
import { CATALOG_IDS, type A2uiServerMessage, type A2uiComponent, type Persona } from "@purplestar/contracts";
import { COMPETITORS, tco } from "./tco.js";
import type { QuoteView } from "./quote-client.js";

export const surfaceId = (quoteId: string) => `tco-${quoteId}`;
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export interface Pick { vendor: string; model: string }
export const DEFAULT_PICK: Pick = { vendor: COMPETITORS[0].vendor, model: COMPETITORS[0].models[0] };
export const validPick = (p: Pick) => COMPETITORS.some((c) => c.vendor === p.vendor && (c.models as readonly string[]).includes(p.model));

export function tcoMessages(q: QuoteView, persona: Persona, pick: Pick, create: boolean): A2uiServerMessage[] {
  const sid = surfaceId(q.id);
  const own = q.price.netTotal ?? q.price.partnerTotal ?? 0;
  const t = tco(q.capacityTb, q.termMonths, own, pick.model);
  const picker = persona !== "customer";
  const ctx = { quoteId: q.id, vendor: { "@path": "/tco/vendor" }, model: { "@path": "/tco/model" } };
  const models = COMPETITORS.find((c) => c.vendor === pick.vendor)?.models ?? [];
  const components: A2uiComponent[] = [
    { id: "root", component: "Panel", title: "5-year TCO (illustrative)", children: [...(picker ? ["picker"] : []), "figures", "table", "note"] },
    ...(picker ? [
      { id: "picker", component: "Grid", columns: "1fr 1fr", gap: "sm", children: ["vendor", "model"] },
      { id: "vendor", component: "ChoicePicker", label: "Compare against", display: "select", options: COMPETITORS.map((c) => ({ value: c.vendor, label: c.vendor })), value: { "@path": "/tco/vendor" }, action: { event: { name: "tco.setCompetitor", context: ctx } } },
      { id: "model", component: "ChoicePicker", label: "Model", display: "select", options: models.map((m) => ({ value: m, label: m })), value: { "@path": "/tco/model" }, action: { event: { name: "tco.setCompetitor", context: ctx } } },
    ] : []),
    { id: "figures", component: "StatRow", stats: { "@path": "/tco/figures" } },
    { id: "table", component: "DataTable", dense: true, columns: [{ key: "item", label: "Cost" }, { key: "ours", label: "PurpleStar", align: "end" }, { key: "theirs", label: pick.model, align: "end" }], rows: { "@path": "/tco/rows" } },
    { id: "note", component: "Text", variant: "caption", text: "What-if comparison with illustrative assumptions. Not a commitment." },
  ];
  const data = {
    tco: {
      vendor: [pick.vendor], model: [pick.model],
      figures: [{ label: "PurpleStar, 5 years", value: usd(t.ours) }, { label: `${pick.model}, 5 years`, value: usd(t.theirs) }, { label: "Estimated saving", value: usd(t.saving), trend: t.saving >= 0 ? "up" : "down" }],
      rows: [...t.rows.map((r, i) => ({ id: `r${i}`, cells: { item: r.item, ours: usd(r.ours), theirs: usd(r.theirs) } })), { id: "total", cells: { item: "Total", ours: usd(t.ours), theirs: usd(t.theirs) } }],
    },
  };
  return [
    ...(create ? [{ version: "1.0" as const, createSurface: { surfaceId: sid, catalogId: CATALOG_IDS.salesV2 } }] : []),
    { version: "1.0", updateComponents: { surfaceId: sid, components } },
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/", value: data } },
  ];
}
