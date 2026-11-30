// Chat replies on catalog sales/v2. The quote wizard runs inside the chat: every step is a new chat message (a new
// surface) built from the SAME field definitions as the quote flow (@purplestar/contracts quoting.ts), bound to one
// /cfg object that every step button sends back whole (agent.goto). The agent has no pricing rules: stats, catalog
// cards and term rows come from sales.quote, persona-filtered.
import {
  CATALOG_IDS, DEMO_OPPORTUNITIES, QUOTE_STEPS, WORKLOADS, cfgRecap, fieldByKey, fieldComponent, installRows,
  type A2uiComponent, type A2uiServerMessage, type DemoOpportunity,
} from "@purplestar/contracts";

type C = A2uiComponent;
const path = (p: string) => ({ "@path": p });
const text = (id: string, t: unknown, variant?: "caption"): C => ({ id, component: "Text", text: t, ...(variant ? { variant } : {}) });
const button = (id: string, label: string, name: string, context: Record<string, unknown>, variant: "primary" | "default" = "default"): C[] => [
  { id, component: "Button", ...(variant === "primary" ? { variant } : {}), child: `${id}Label`, action: { event: { name, context } } },
  text(`${id}Label`, label),
];
export const workloadLabel = (w: string) => WORKLOADS.find((x) => x.value === w)?.label ?? w;
export const newSurfaceId = () => `chat-${crypto.randomUUID().slice(0, 8)}`;

/** One chat message: a new surface with its components and data. */
export function message(components: C[], data: Record<string, unknown> = {}, surfaceId = newSurfaceId()): A2uiServerMessage[] {
  return [
    { version: "1.0", createSurface: { surfaceId, catalogId: CATALOG_IDS.salesV2 } },
    { version: "1.0", updateComponents: { surfaceId, components } },
    { version: "1.0", updateDataModel: { surfaceId, path: "/", value: data } },
  ];
}
export const textReply = (t: string) => message([{ id: "root", component: "Column", children: ["t"] }, text("t", t)]);

export const HELP = "I build a quote the same way the quote builder does. Try **Size 350 TB for VMware, 3 years**.\n\n1. I ask which **opportunity** to quote on (pick one, or name it, e.g. \"for Contoso\").\n2. **Catalog**: filters and the products that fit.\n3. **Configure**: product, subscription and services, prefilled from what you said.\n4. A **summary** with **Create quote**, then **Open quote**.\n\nYou can also say **Compare terms for 500 TB**.";

// ---- the wizard ----
export const STEP_IDS = ["opportunity", ...QUOTE_STEPS.map((s) => s.id), "summary"] as const;
export type StepId = (typeof STEP_IDS)[number];
const prevOf = (s: StepId) => STEP_IDS[Math.max(0, STEP_IDS.indexOf(s) - 1)];
const nextOf = (s: StepId) => STEP_IDS[Math.min(STEP_IDS.length - 1, STEP_IDS.indexOf(s) + 1)];
const goto = (to: StepId) => ({ to, cfg: path("/cfg") });

/** "I picked up Capacity: 350 TB, Workload: VMware, Term: 36 months. " */
export const prefillNote = (cfg: Record<string, unknown>, keys: string[]) => {
  const bits = cfgRecap(cfg, keys).map((r) => `${r.label}: ${r.value}`);
  return bits.length ? `I picked up ${bits.join(", ")}. ` : "";
};

/** /cfg as the components bind it: the opportunity picker holds a one-element array. */
const model = (cfg: Record<string, unknown>) => ({ ...cfg, opportunityId: cfg.opportunityId ? [String(cfg.opportunityId)] : [] });

function nav(step: StepId): { comps: C[]; ids: string[] } {
  const comps: C[] = [], ids: string[] = [];
  if (step !== "opportunity") { comps.push(...button("back", "Back", "agent.goto", goto(prevOf(step)))); ids.push("back"); }
  if (step !== "summary") { comps.push(...button("next", step === "opportunity" ? "Continue" : "Next", "agent.goto", goto(nextOf(step)), "primary")); ids.push("next"); }
  if (step !== "summary" && step !== "opportunity") { comps.push(...button("defaults", "Use defaults and review", "agent.goto", goto("summary"))); ids.push("defaults"); }
  return { comps, ids };
}

export function opportunityStep(cfg: Record<string, unknown>, prefilled: string[], notice = ""): A2uiServerMessage[] {
  const nv = nav("opportunity");
  return message([
    { id: "root", component: "Column", children: ["msg", "pick", "btns"] },
    text("msg", `${notice}${prefillNote(cfg, prefilled)}**Which opportunity is this quote for?** Pick one, or name it in the chat.`),
    { id: "pick", component: "ChoicePicker", label: "Opportunity", display: "select", options: DEMO_OPPORTUNITIES.map((o) => ({ value: o.id, label: `${o.id} · ${o.account} · ${o.name}` })), value: path("/cfg/opportunityId") },
    { id: "btns", component: "Row", children: nv.ids },
    ...nv.comps,
  ], { cfg: model(cfg) });
}

/** A wizard step as chat inputs: the shared field builder, bound to /cfg, without per-field actions. */
export function fieldsStep(step: Exclude<StepId, "opportunity" | "summary">, cfg: Record<string, unknown>, opp: DemoOpportunity, prefilled: string[], products: unknown[], first: boolean): A2uiServerMessage[] {
  const def = QUOTE_STEPS.find((s) => s.id === step)!;
  const nv = nav(step);
  const comps: C[] = [], kids: string[] = [];
  for (const key of def.fields) {
    const f = fieldByKey(key);
    if (f.kind === "checkbox") { kids.push(`l_${key}`); comps.push(text(`l_${key}`, `**${f.label}**`)); }
    kids.push(`f_${key}`);
    comps.push(fieldComponent(f, { id: `f_${key}`, valuePath: `/cfg/${key}`, rowsPath: "/view/installRows", selectable: true }) as C);
  }
  const intro = step === "catalog"
    ? `${first ? `Quoting on **${opp.account}** (${opp.id}). ` : ""}${prefillNote(cfg, first ? prefilled : [])}**Catalog:** narrow the list, then pick a product, or go on and I use the best fit for your capacity.`
    : `**${def.title}.** ${prefillNote(cfg, prefilled.filter((k) => (def.fields as readonly string[]).includes(k)))}Adjust anything, or keep the defaults.`;
  const grid: C[] = step === "catalog"
    ? [{ id: "products", component: "ProductGrid", items: path("/view/products"), skuType: path("/cfg/skuType"), family: path("/cfg/family"), line: path("/cfg/line"), generation: path("/cfg/generation"), capacity: path("/cfg/capacity"), layout: "list", selected: path("/cfg/productId") }]
    : [];
  return message([
    { id: "root", component: "Column", children: ["msg", ...kids, ...grid.map((g) => g.id), "btns"] },
    text("msg", intro),
    ...comps, ...grid,
    { id: "btns", component: "Row", children: nv.ids }, ...nv.comps,
  ], { cfg: model(cfg), view: { installRows: installRows(), products } });
}

const RECAP = ["capacity", "workload", "unit", "connectivity", "dcPower", "subscriptionLevel", "siteType", "term", "supportTier", "provider", "supportMode", "deliveryOwner", "deliveryModel"];

export function summaryStep(cfg: Record<string, unknown>, opp: DemoOpportunity, product: string, stats: unknown[], termRows: Record<string, unknown>[]): A2uiServerMessage[] {
  const nv = nav("summary");
  const install = fieldByKey("installService").options!.find((o) => o.value === cfg.installService)?.label ?? String(cfg.installService);
  return message([
    { id: "root", component: "Column", children: ["msg", "stats", "recapTitle", "recap", "termsTitle", "terms", "btns"] },
    text("msg", `**Summary for ${opp.account}** (${opp.id}): ${product}. Check it, then create the quote. You can still change everything in the quote builder.`),
    { id: "stats", component: "StatGrid", columns: 2, items: path("/view/stats") },
    text("recapTitle", "**Configuration**"),
    { id: "recap", component: "StatGrid", columns: 2, items: path("/view/recap") },
    text("termsTitle", "**Compare terms** at this capacity:", "caption"),
    { id: "terms", component: "OptionTable", rows: path("/view/termRows"), columns: columnsFor(termRows[0] ?? {}, "termMonths"), rowKey: "id", selected: path("/view/term"), selectable: false },
    { id: "btns", component: "Row", children: [...nv.ids, "create"] },
    ...nv.comps,
    ...button("create", "Create quote", "agent.createQuote", { cfg: path("/cfg") }, "primary"),
  ], { cfg: model(cfg), view: { stats, recap: [...cfgRecap(cfg, RECAP), { label: "Installation", value: install }], termRows: termRows.map((r) => cellsFor(r, "termMonths")), term: String((cfg.term as string[])[0]) } });
}

export function createdReply(quoteId: string, opp: DemoOpportunity, cfg: Record<string, unknown>): A2uiServerMessage[] {
  const [cap, term, wl] = cfgRecap(cfg, ["capacity", "term", "workload"]).map((r) => r.value);
  return message([
    { id: "root", component: "Column", children: ["msg", "btns"] },
    text("msg", `Created **${quoteId}** for ${opp.account}: ${cap}, ${term}, ${wl}. It's a draft: open it to review the Quote Builder.`),
    { id: "btns", component: "Row", children: ["openQuote"] },
    // An outcome the portal handles: services never navigate. Step 3 is the Quote Builder.
    ...button("openQuote", "Open quote", "portal.openQuote", { quoteId, step: 3 }, "primary"),
  ]);
}

// ---- compare terms: the chat producer of the shared OptionTable ----
const FIELD_LABELS: Record<string, [string, "currency" | "percent"]> = {
  listMonthly: ["List / month", "currency"], listTotal: ["List total", "currency"], discountPct: ["Discount", "percent"],
  netMonthly: ["Net / month", "currency"], netTotal: ["Net total", "currency"], marginPct: ["Margin", "percent"],
  partnerMonthly: ["Partner price / month", "currency"], partnerTotal: ["Partner price total", "currency"],
};
/** Compact columns that fit a chat panel: the prices the caller may see, plus margin when sent (sellers only). */
const COMPACT = ["netMonthly", "netTotal", "partnerMonthly", "partnerTotal", "marginPct"];
export function columnsFor(row: Record<string, unknown>, first: "capacityTb" | "termMonths") {
  const lead = first === "capacityTb" ? { key: "capacityTb", label: "Capacity" } : { key: "termMonths", label: "Term" };
  return [lead, ...COMPACT.filter((k) => k in row).map((k) => ({ key: k, label: FIELD_LABELS[k][0], align: "end" }))];
}
const usd0 = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export function cellsFor(row: Record<string, unknown>, first: "capacityTb" | "termMonths") {
  const cells: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) {
    if (k === "capacityTb") cells[k] = `${Number(v).toLocaleString("en-US")} TB`;
    else if (k === "termMonths") cells[k] = `${v} months`;
    else if (FIELD_LABELS[k]) cells[k] = FIELD_LABELS[k][1] === "percent" ? `${v}%` : usd0(Number(v));
  }
  return { id: String(row[first]), cells };
}

export function compareReply(capacityTb: number, workload: string, rows: Record<string, unknown>[]): A2uiServerMessage[] {
  return message([
    { id: "root", component: "Column", children: ["msg", "options", "note", "btns"] },
    text("msg", `Here is **${capacityTb.toLocaleString("en-US")} TB** for ${workloadLabel(workload)} at 12, 36 and 60 months. Longer terms lower the monthly rate.`),
    { id: "options", component: "OptionTable", rows: path("/rows"), columns: columnsFor(rows[0] ?? {}, "termMonths"), rowKey: "id", selected: path("/selectedTerm"), selectable: true },
    text("note", "Illustrative pricing from the quote service. Pick a term, then quote it.", "caption"),
    { id: "btns", component: "Row", children: ["quoteThis"] },
    ...button("quoteThis", "Quote this", "agent.goto", { to: "opportunity", capacity: capacityTb, workload: [workload], term: path("/selectedTerm") }, "primary"),
  ], { rows: rows.map((r) => cellsFor(r, "termMonths")), selectedTerm: "36" });
}
