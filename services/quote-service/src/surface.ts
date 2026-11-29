// Builds the A2UI v1.0 surface for one quote. All values are computed here; apps only render.
import { CATALOG_IDS, CAPACITIES_TB, TERMS_MONTHS, WORKLOADS, DEMO_OPPORTUNITIES, type Persona, type A2uiServerMessage, type A2uiComponent } from "@everpure/contracts";
import { price, priceForPersona, powerAndSpace } from "./pricing.js";
import type { Quote } from "./store.js";

export interface RenderOptions {
  persona: Persona; powerSpace: boolean; viewStep?: number;
  /** False for callers without quote:write: edit controls and Submit are left out. */
  canWrite?: boolean;
}

const SALES = { "@catalogId": CATALOG_IDS.sales };
const STEPS = ["Configure", "Term and options", "Review and submit"];
export const surfaceId = (quoteId: string) => `quote-${quoteId}`;

const text = (id: string, t: unknown, variant?: "caption") => ({ id, component: "Text", text: t, ...(variant ? { variant } : {}) });
const button = (id: string, label: string, name: string, context: Record<string, unknown>, variant: "primary" | "default" = "default"): A2uiComponent[] => [
  { id, component: "Button", variant, child: `${id}Label`, action: { event: { name, context } } },
  text(`${id}Label`, label),
];

const STATUS_LABEL = { draft: "Draft", pending: "Submitted for approval", approved: "Approved" } as const;
const STATUS_TONE = { draft: "neutral", pending: "info", approved: "success" } as const;

function columns(persona: Persona) {
  const cap = { key: "capacityTb", label: "Capacity", format: "tb", align: "start" };
  switch (persona) {
    case "seller":
      return [cap, { key: "listMonthly", label: "List / month", format: "currency" }, { key: "discountPct", label: "Discount", format: "percent" }, { key: "netMonthly", label: "Net / month", format: "currency" }, { key: "netTotal", label: "Net total", format: "currency" }, { key: "marginPct", label: "Margin", format: "percent" }];
    case "partner":
      return [cap, { key: "partnerMonthly", label: "Partner price / month", format: "currency" }, { key: "partnerTotal", label: "Partner price total", format: "currency" }];
    case "customer":
      return [cap, { key: "listMonthly", label: "List / month", format: "currency" }, { key: "netMonthly", label: "Net / month", format: "currency" }, { key: "netTotal", label: "Net total", format: "currency" }];
  }
}

function summary(q: Quote, persona: Persona) {
  const p = price(q.capacityTb, q.termMonths);
  const base = [
    { key: "capacity", label: "Capacity", value: `${q.capacityTb} TB`, format: "text" },
    { key: "term", label: "Term", value: `${q.termMonths} months`, format: "text" },
    { key: "workload", label: "Workload", value: WORKLOADS.find((w) => w.value === q.workload)?.label ?? q.workload, format: "text" },
  ];
  switch (persona) {
    case "seller":
      return { emphasis: "net", lines: [...base,
        { key: "list", label: "List price", value: p.listTotal, format: "currency" },
        ...(p.volumeBreakPct ? [{ key: "volume", label: "Volume break", value: p.volumeBreakPct, format: "percent" }] : []),
        { key: "discount", label: "Discount", value: p.discountPct, format: "percent" },
        { key: "margin", label: "Margin", value: p.marginPct, format: "percent" },
        { key: "net", label: "Net price", value: p.netTotal, format: "currency" }] };
    case "partner":
      return { emphasis: "partner", lines: [...base,
        { key: "partnerMonthly", label: "Partner price / month", value: p.netMonthly, format: "currency" },
        { key: "partner", label: "Partner price", value: p.netTotal, format: "currency" }] };
    case "customer":
      return { emphasis: "net", lines: [...base,
        { key: "list", label: "List price", value: p.listTotal, format: "currency" },
        { key: "net", label: "Net price", value: p.netTotal, format: "currency" }] };
  }
}

/** Compact live price under the step 1 choices. Same persona rules as everywhere: no discount or margin for partners and customers. */
function quickSummary(q: Quote, persona: Persona) {
  const p = price(q.capacityTb, q.termMonths);
  switch (persona) {
    case "seller":
      return { emphasis: "net", lines: [
        { key: "list", label: "List total", value: p.listTotal, format: "currency" },
        { key: "discount", label: "Discount", value: p.discountPct, format: "percent" },
        { key: "margin", label: "Margin", value: p.marginPct, format: "percent" },
        { key: "net", label: "Net price", value: p.netTotal, format: "currency" }] };
    case "partner":
      return { emphasis: "partner", lines: [
        { key: "list", label: "List total", value: p.listTotal, format: "currency" },
        { key: "partner", label: "Partner price", value: p.netTotal, format: "currency" }] };
    case "customer":
      return { emphasis: "net", lines: [
        { key: "list", label: "List price", value: p.listTotal, format: "currency" },
        { key: "net", label: "Net price", value: p.netTotal, format: "currency" }] };
  }
}

/** The data model the surface binds to. Persona-filtered here: fields a persona can't see are never included. */
export function dataModel(q: Quote, opts: RenderOptions) {
  const step = opts.viewStep ?? q.step;
  const sum = summary(q, opts.persona);
  const ps = powerAndSpace(q.capacityTb);
  const quick = quickSummary(q, opts.persona);
  const opp = DEMO_OPPORTUNITIES.find((o) => o.id === q.opportunityId);
  const account = opp?.account ?? q.opportunityId;
  return {
    quote: {
      id: q.id, opportunityId: q.opportunityId, status: q.status, statusLabel: STATUS_LABEL[q.status], account,
      title: `## ${opp?.name ?? account}`, subline: `Quote ${q.id} · Opp ${q.opportunityId}`,
    },
    ui: { step, steps: STEPS },
    form: { capacity: [String(q.capacityTb)], workload: [q.workload], term: [String(q.termMonths)], options: q.options.map(String) },
    optionRows: q.options.slice().sort((a, b) => a - b).map((tb) => priceForPersona(price(tb, q.termMonths), opts.persona)),
    selectedOption: String(q.capacityTb),
    summary: sum.lines,
    summaryEmphasis: sum.emphasis,
    quickSummary: quick.lines,
    quickEmphasis: quick.emphasis,
    ...(opts.powerSpace ? { power: { kw: String(ps.kw), rackUnits: String(ps.rackUnits) } } : {}),
  };
}

export function components(q: Quote, opts: RenderOptions): A2uiComponent[] {
  const step = opts.viewStep ?? q.step;
  const qid = q.id;
  const editable = q.status === "draft" && opts.canWrite !== false;
  const nav = (back: boolean, next: { label: string; name: string; primary?: boolean } | null): A2uiComponent[] => [
    { id: "nav", component: "Row", justify: "spaceBetween", children: [back ? "navBack" : "navSpacer", next ? "navNext" : "navSpacer2"] },
    ...(back ? button("navBack", "Back", "quote.prevStep", { quoteId: qid, fromStep: { "@path": "/ui/step" } }) : [text("navSpacer", "")]),
    ...(next ? button("navNext", next.label, next.name, { quoteId: qid, fromStep: { "@path": "/ui/step" } }, next.primary ? "primary" : "default") : [text("navSpacer2", "")]),
  ];
  const power: A2uiComponent[] = opts.powerSpace
    ? [
        { id: "power", component: "Column", children: ["powerTitle", "powerKw", "powerRu"] },
        text("powerTitle", "### Power and space"),
        { id: "powerKw", component: "StatRow", ...SALES, label: "Estimated power", value: { "@path": "/power/kw" }, unit: "kW" },
        { id: "powerRu", component: "StatRow", ...SALES, label: "Rack space", value: { "@path": "/power/rackUnits" }, unit: "RU" },
      ]
    : [];
  const header: A2uiComponent[] = [
    { id: "headRow", component: "Row", justify: "spaceBetween", align: "start", children: ["headText", "status"] },
    { id: "headText", component: "Column", children: ["title", "subline"] },
    text("title", { "@path": "/quote/title" }),
    text("subline", { "@path": "/quote/subline" }, "caption"),
    { id: "status", component: "Badge", ...SALES, label: { "@path": "/quote/statusLabel" }, tone: STATUS_TONE[q.status] },
    text("subtitle", "Illustrative pricing. Not a real offer.", "caption"),
    { id: "stepper", component: "Stepper", ...SALES, steps: { "@path": "/ui/steps" }, current: { "@path": "/ui/step" } },
  ];
  const body: A2uiComponent[] = [];
  let bodyRoot: string[];
  if (step === 0) {
    bodyRoot = ["capacity", "workload", "quick", "nav"];
    body.push(
      { id: "capacity", component: "ChoicePicker", ...SALES, label: "Capacity", options: CAPACITIES_TB.map((tb) => ({ label: `${tb.toLocaleString("en-US")} TB`, value: String(tb) })), value: { "@path": "/form/capacity" }, ...(editable ? { action: { event: { name: "quote.setCapacity", context: { quoteId: qid, capacityTb: { "@path": "/form/capacity" } } } } } : {}) },
      { id: "workload", component: "ChoicePicker", ...SALES, label: "Workload", options: WORKLOADS.map((w) => ({ label: w.label, value: w.value })), value: { "@path": "/form/workload" }, ...(editable ? { action: { event: { name: "quote.setWorkload", context: { quoteId: qid, workload: { "@path": "/form/workload" } } } } } : {}) },
      { id: "quick", component: "PriceSummary", ...SALES, lines: { "@path": "/quickSummary" }, emphasis: { "@path": "/quickEmphasis" }, note: "Illustrative pricing. Changes as you pick." },
      ...nav(false, { label: "Next: term and options", name: "quote.nextStep", primary: true }),
    );
  } else if (step === 1) {
    bodyRoot = ["term", "options", "table", ...(opts.powerSpace ? ["power"] : []), "nav"];
    body.push(
      { id: "term", component: "ChoicePicker", ...SALES, label: "Term", options: TERMS_MONTHS.map((m) => ({ label: `${m} months`, value: String(m) })), value: { "@path": "/form/term" }, ...(editable ? { action: { event: { name: "quote.setTerm", context: { quoteId: qid, termMonths: { "@path": "/form/term" } } } } } : {}) },
      { id: "options", component: "ChoicePicker", ...SALES, label: "Capacity options to offer", multiple: true, options: CAPACITIES_TB.map((tb) => ({ label: `${tb.toLocaleString("en-US")} TB`, value: String(tb) })), value: { "@path": "/form/options" }, ...(editable ? { action: { event: { name: "quote.setOptions", context: { quoteId: qid, options: { "@path": "/form/options" } } } } } : {}) },
      // Picking a row sets the quote's capacity, so step 3 prices what was picked. Readers get a plain table.
      { id: "table", component: "OptionTable", ...SALES, rows: { "@path": "/optionRows" }, columns: columns(opts.persona), rowKey: "capacityTb", current: { "@path": "/selectedOption" }, currentLabel: "On quote",
        selectable: editable, ...(editable ? { action: { event: { name: "quote.setCapacity", context: { quoteId: qid, capacityTb: { "@path": "/selectedOption" } } } } } : {}) },
      ...power,
      ...nav(true, { label: "Next: review", name: "quote.nextStep", primary: true }),
    );
  } else {
    bodyRoot = ["summary", ...(opts.powerSpace ? ["power"] : []), "nav"];
    body.push(
      { id: "summary", component: "PriceSummary", ...SALES, lines: { "@path": "/summary" }, emphasis: { "@path": "/summaryEmphasis" }, note: "Illustrative pricing." },
      ...power,
      ...nav(true, editable ? { label: "Submit for approval", name: "quote.submit", primary: true } : null),
    );
  }
  return [
    { id: "root", component: "Column", children: ["header", "body"] },
    { id: "header", component: "Column", children: ["headRow", "subtitle", "stepper"] },
    { id: "body", component: "Card", child: "bodyCol" },
    { id: "bodyCol", component: "Column", children: bodyRoot },
    ...header,
    ...body,
  ];
}

/** Open: a full surface. */
export function openMessages(q: Quote, opts: RenderOptions): A2uiServerMessage[] {
  const sid = surfaceId(q.id);
  return [
    { version: "1.0", createSurface: { surfaceId: sid, catalogId: CATALOG_IDS.core } },
    { version: "1.0", updateComponents: { surfaceId: sid, components: components(q, opts) } },
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/", value: dataModel(q, opts) } },
  ];
}

/** After an action: replace components and data. */
export function updateMessages(q: Quote, opts: RenderOptions): A2uiServerMessage[] {
  const sid = surfaceId(q.id);
  return [
    { version: "1.0", updateComponents: { surfaceId: sid, components: components(q, opts) } },
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/", value: dataModel(q, opts) } },
  ];
}
