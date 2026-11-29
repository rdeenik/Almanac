// Builds the A2UI v1.0 surface for one quote on catalog sales/v2: Catalog -> Configure -> Quote Builder.
// All values (prices, labels, what each persona sees) are computed here; apps only render.
import { CATALOG_IDS, TERMS_MONTHS, WORKLOADS, DEMO_OPPORTUNITIES, type Persona, type A2uiServerMessage, type A2uiComponent } from "@everpure/contracts";
import { price, powerAndSpace, type Price } from "./pricing.js";
import { PRODUCTS, CONNECTIVITY, CAPACITY_STEP_TB, productById, type Product } from "./products.js";
import type { Quote } from "./store.js";

export interface RenderOptions {
  persona: Persona; powerSpace: boolean; viewStep?: number;
  /** False for callers without quote:write: inputs are disabled and Submit is left out. */
  canWrite?: boolean;
}

export const STEPS = [{ id: "catalog", label: "Catalog" }, { id: "configure", label: "Configure" }, { id: "quote-builder", label: "Quote Builder" }];
export const surfaceId = (quoteId: string) => `quote-${quoteId}`;

const STATUS_LABEL = { draft: "Draft", pending: "Submitted for approval", approved: "Approved" } as const;
const STATUS_TONE = { draft: "neutral", pending: "info", approved: "positive" } as const;

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd0 = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const tb = (n: number) => `${n.toLocaleString("en-US")} TB`;
const pct = (n: number) => `${n.toFixed(2)}%`;
const act = (name: string, context: Record<string, unknown>) => ({ event: { name, context } });

/** The price a persona works with: net for sellers and customers, partner price for partners (same amount). */
const headline = (p: Price) => ({ monthly: p.netMonthly, total: p.netTotal });
const priceOf = (q: Quote, capacityTb = q.capacityTb) => price(capacityTb, q.termMonths, productById(q.productId).rateFactor);

// ---------- persona views: fields a persona can't see are never computed into the payload ----------

function productCards(persona: Persona, termMonths: number) {
  return PRODUCTS.map((p) => {
    const from = price(p.lo, termMonths, p.rateFactor);
    const amount = persona === "partner" ? from.netMonthly : persona === "seller" ? from.netMonthly : from.listMonthly;
    return {
      id: p.id, title: p.title, tag: p.tag,
      stats: [{ label: "Rack Units", value: String(p.rackUnits) }, { label: "Line", value: p.line }],
      range: { label: "Usable Capacity", lo: p.lo, hi: p.hi, min: p.min, max: p.max },
      priceLabel: persona === "partner" ? "Partner price from / month" : persona === "customer" ? "List price from / month" : "Net price from / month",
      price: usd(amount),
      facets: { family: p.family, line: p.line },
    };
  });
}

function figures(p: Price, persona: Persona) {
  switch (persona) {
    case "seller":
      return [
        { label: "List Amount", value: usd(p.listTotal) },
        { label: "Discount", value: usd(p.listTotal - p.netTotal), tag: pct(p.discountPct) },
        { label: "Net Amount", value: usd(p.netTotal), tag: `${p.marginPct}% margin` },
      ];
    case "partner":
      return [{ label: "Partner Amount", value: usd(p.netTotal) }, { label: "Partner / month", value: usd(p.netMonthly) }];
    case "customer":
      return [{ label: "List Amount", value: usd(p.listTotal) }, { label: "Net Amount", value: usd(p.netTotal) }];
  }
}

function priceLines(q: Quote, p: Price, persona: Persona) {
  const base = [{ label: "Capacity", value: tb(q.capacityTb) }, { label: "Term", value: `${q.termMonths} months` }];
  switch (persona) {
    case "seller":
      return [...base, { label: "List price", amount: p.listTotal },
        ...(p.volumeBreakPct ? [{ label: `Volume break (${p.volumeBreakPct}%)`, value: "included", tone: "muted" }] : []),
        { label: `Discount (${p.discountPct}%)`, amount: -(p.listTotal - p.netTotal), kind: "discount" },
        { label: "Margin", value: `${p.marginPct}%`, tone: "muted" }];
    case "partner":
      return [...base, { label: "Partner price / month", amount: p.netMonthly }];
    case "customer":
      return [...base, { label: "List price", amount: p.listTotal }, { label: "Net price / month", amount: p.netMonthly }];
  }
}

function optionColumns(persona: Persona) {
  const cap = { key: "capacity", label: "Capacity" };
  switch (persona) {
    case "seller":
      return [cap, { key: "list", label: "List / month", align: "end" }, { key: "net", label: "Net / month", align: "end" }, { key: "total", label: "Net total", align: "end" }, { key: "margin", label: "Margin", align: "end" }];
    case "partner":
      return [cap, { key: "net", label: "Partner price / month", align: "end" }, { key: "total", label: "Partner price total", align: "end" }];
    case "customer":
      return [cap, { key: "list", label: "List / month", align: "end" }, { key: "net", label: "Net / month", align: "end" }, { key: "total", label: "Net total", align: "end" }];
  }
}

function optionRows(q: Quote, persona: Persona) {
  return q.options.slice().sort((a, b) => a - b).map((c) => {
    const p = priceOf(q, c);
    const cells: Record<string, string> = { capacity: c === q.capacityTb ? `${tb(c)} · on quote` : tb(c), net: usd0(p.netMonthly), total: usd0(p.netTotal) };
    if (persona !== "partner") cells.list = usd0(p.listMonthly);
    if (persona === "seller") cells.margin = `${p.marginPct}%`;
    return { id: String(c), cells };
  });
}

function bom(q: Quote, product: Product, p: Price) {
  const total = usd(headline(p).total);
  const sub = (n: number, sku: string, desc: string, qty: string, extra: Record<string, string> = {}) => ({ id: `s${n}`, kind: "sub", cells: { no: `1.${n}`, sku, desc, qty, ...extra } });
  const lines = [
    [`${product.sku}-CTO`, `${product.title} ${product.tag}, configured to order`, "1", { total }],
    [`CHASS-${product.rackUnits}RU`, `Chassis, ${product.rackUnits} RU`, "1"],
    [`CAP-${q.capacityTb}TB`, `Usable capacity, ${tb(q.capacityTb)}`, String(q.capacityTb / CAPACITY_STEP_TB)],
    [q.connectivity === "FC" ? "IO-FC64-4P" : "IO-ETH100-4P", CONNECTIVITY.find((c) => c.value === q.connectivity)!.label, "2"],
    ...(q.dcPower ? [["PWR-DC-2", "DC power supplies", "2"]] : []),
    [`SUB-${q.termMonths}M`, `Subscription, ${q.termMonths} months`, "1"],
  ] as [string, string, string, Record<string, string>?][];
  return [
    { id: "g1", kind: "group", cells: { no: "1", sku: `Appliance 1 · ${product.title} ${product.tag}` } },
    ...lines.map(([sku, desc, qty, extra], i) => sub(i + 1, sku, desc, qty, extra)),
  ];
}

function cards(q: Quote, product: Product, p: Price) {
  return [{
    id: "a1", subtitle: "Appliance 1", title: product.title, tag: product.tag, qty: 1, price: usd(headline(p).total),
    groups: [{ lines: [
      { sku: `${product.sku}-CTO`, qty: 1, term: `${q.termMonths} mo`, price: usd(headline(p).total) },
      { sku: `CAP-${q.capacityTb}TB`, qty: q.capacityTb / CAPACITY_STEP_TB, price: "included" },
    ] }],
  }];
}

/** The data model the surface binds to. Persona-filtered here: fields a persona can't see are never included. */
export function dataModel(q: Quote, opts: RenderOptions) {
  const step = opts.viewStep ?? q.step;
  const product = productById(q.productId);
  const p = priceOf(q);
  const opp = DEMO_OPPORTUNITIES.find((o) => o.id === q.opportunityId);
  const ps = powerAndSpace(q.capacityTb);
  return {
    view: {
      step, title: q.name, status: STATUS_LABEL[q.status],
      heading: `## ${q.name}`, subline: `Quote ${q.id} · Opp ${q.opportunityId}${opp ? ` · ${opp.account}` : ""}`,
    },
    sel: q.productId,
    products: productCards(opts.persona, q.termMonths),
    form: { name: q.name, workload: [q.workload], connectivity: [q.connectivity], dcPower: q.dcPower, capacity: q.capacityTb, term: [String(q.termMonths)] },
    specs: [{ label: "Rack Units", value: String(product.rackUnits + (q.capacityTb > product.hi ? 2 : 0)) }, { label: "Usable Capacity", value: tb(q.capacityTb) }, { label: "Connectivity", value: q.connectivity }],
    meta: [{ label: "Term", value: `${q.termMonths} months` }, { label: "Workload", value: WORKLOADS.find((w) => w.value === q.workload)?.label ?? q.workload }],
    stats: figures(p, opts.persona),
    rows: bom(q, product, p),
    cards: cards(q, product, p),
    options: optionRows(q, opts.persona),
    current: String(q.capacityTb),
    lines: priceLines(q, p, opts.persona),
    total: headline(p).total,
    ...(opts.powerSpace ? { power: [{ label: "Estimated power", value: `${ps.kw} kW` }, { label: "Rack space", value: `${ps.rackUnits} RU` }] } : {}),
  };
}

export function components(q: Quote, opts: RenderOptions): A2uiComponent[] {
  const step = opts.viewStep ?? q.step;
  const qid = q.id;
  const editable = q.status === "draft" && opts.canWrite !== false;
  const product = productById(q.productId);
  const lock = editable ? {} : { disabled: true };
  const on = (name: string, context: Record<string, unknown>) => (editable ? { action: act(name, { quoteId: qid, ...context }) } : {});
  const text = (id: string, t: unknown) => ({ id, component: "Text", text: t });

  const head: A2uiComponent[] = [
    { id: "crumbs", component: "Breadcrumbs", items: [{ label: "Opportunities", action: act("portal.openOpportunities", {}) }, { label: { "@path": "/view/title" } }] },
    { id: "headRow", component: "Row", justify: "spaceBetween", align: "start", children: ["headText", "status"] },
    { id: "headText", component: "Column", children: ["heading", "subline"] },
    text("heading", { "@path": "/view/heading" }),
    { id: "subline", component: "Text", variant: "caption", text: { "@path": "/view/subline" } },
    { id: "status", component: "Badge", label: { "@path": "/view/status" }, tone: STATUS_TONE[q.status] },
    { id: "stepper", component: "Stepper", steps: STEPS, current: { "@path": "/view/step" } },
  ];

  const power: A2uiComponent[] = opts.powerSpace
    ? [{ id: "powerPanel", component: "Panel", title: "Power and space", tone: "muted", children: ["power"] }, { id: "power", component: "StatRow", stats: { "@path": "/power" } }]
    : [];

  const body: A2uiComponent[] = [];
  let bodyIds: string[];
  if (step === 0) {
    bodyIds = ["tabs"];
    body.push(
      { id: "tabs", component: "Tabs", tabs: [{ title: "Product Catalog", child: "catalog" }, { title: "Import from Sizer", child: "sizer" }] },
      { id: "catalog", component: "ProductGrid", items: { "@path": "/products" }, selected: { "@path": "/sel" }, layout: "grid", ...on("quote.setProduct", { productId: { "@path": "/sel" } }) },
      text("sizer", "Import a sizing from the Sizer tool. Not connected in this prototype: pick a product from the catalog instead."),
    );
  } else if (step === 1) {
    bodyIds = ["product", "cfgGrid", ...(opts.powerSpace ? ["powerPanel"] : [])];
    const capRange = { min: product.min, max: product.max, step: CAPACITY_STEP_TB };
    body.push(
      { id: "product", component: "ProductHeader", name: product.title, tag: product.tag, specs: { "@path": "/specs" }, meta: { "@path": "/meta" } },
      { id: "cfgGrid", component: "Grid", columns: "2fr 1fr", gap: "md", children: ["cfgPanel", "subPanel"] },
      { id: "cfgPanel", component: "Panel", title: "Configuration", children: ["name", "workload", "connectivity", "capacity", "dc"] },
      { id: "name", component: "Field", label: "Quote Name", value: { "@path": "/form/name" }, ...lock, ...on("quote.setConfig", { field: "name", value: { "@path": "/form/name" } }) },
      { id: "workload", component: "ChoicePicker", label: "Workload", display: "chips", options: WORKLOADS.map((w) => ({ value: w.value, label: w.label })), value: { "@path": "/form/workload" }, ...lock, ...on("quote.setWorkload", { workload: { "@path": "/form/workload" } }) },
      { id: "connectivity", component: "ChoicePicker", label: "Connectivity", display: "chips", options: CONNECTIVITY.map((c) => ({ value: c.value, label: c.value, description: c.label })), value: { "@path": "/form/connectivity" }, ...lock, ...on("quote.setConfig", { field: "connectivity", value: { "@path": "/form/connectivity" } }) },
      { id: "capacity", component: "Slider", label: "Capacity", ...capRange, unit: "TB", showInput: true, value: { "@path": "/form/capacity" }, ...lock, ...on("quote.setCapacity", { capacityTb: { "@path": "/form/capacity" } }) },
      { id: "dc", component: "CheckBox", label: "DC power supplies", value: { "@path": "/form/dcPower" }, ...lock, ...on("quote.setConfig", { field: "dcPower", value: { "@path": "/form/dcPower" } }) },
      { id: "subPanel", component: "Panel", title: "Subscription", children: ["term", "figures"] },
      { id: "term", component: "ChoicePicker", label: "Term", display: "cards", options: TERMS_MONTHS.map((m) => ({ value: String(m), label: `${m} months`, ...(m === 36 ? { badge: "Most chosen" } : {}) })), value: { "@path": "/form/term" }, ...lock, ...on("quote.setTerm", { termMonths: { "@path": "/form/term" } }) },
      { id: "figures", component: "StatGrid", columns: 1, items: { "@path": "/stats" } },
    );
  } else {
    bodyIds = ["builder", ...(opts.powerSpace ? ["powerPanel"] : [])];
    body.push(
      { id: "builder", component: "Grid", columns: "2fr 1fr", gap: "md", children: ["left", "right"] },
      { id: "left", component: "Column", children: ["bomPanel", "optPanel"] },
      { id: "bomPanel", component: "Panel", title: "Bill of materials", children: ["bom"] },
      { id: "bom", component: "DataTable", columns: [{ key: "no", label: "", width: "48px" }, { key: "sku", label: "Product Name" }, { key: "desc", label: "Description" }, { key: "qty", label: "Qty", align: "end" }, { key: "total", label: "Total", align: "end" }], rows: { "@path": "/rows" } },
      { id: "optPanel", component: "Panel", title: "Capacity options", children: ["options"] },
      // Picking a row sets the quote's capacity. Readers get a plain table.
      { id: "options", component: "OptionTable", columns: optionColumns(opts.persona), rows: { "@path": "/options" }, rowKey: "id", selected: { "@path": "/current" }, selectable: editable, ...on("quote.setCapacity", { capacityTb: { "@path": "/current" } }) },
      { id: "right", component: "Column", children: ["figures", "summary", "cards", "docs"] },
      { id: "figures", component: "StatGrid", columns: 1, items: { "@path": "/stats" } },
      { id: "summary", component: "PriceSummary", title: "Summary", lines: { "@path": "/lines" }, total: { "@path": "/total" }, note: "Illustrative pricing. Not a real offer." },
      { id: "cards", component: "SummaryCardList", items: { "@path": "/cards" }, selected: "a1" },
      { id: "docs", component: "Dialog", label: "Assumptions", title: "Pricing assumptions", children: ["docsText"] },
      text("docsText", "Prices are illustrative. Volume break of 10% from 500 TB. Subscription billed monthly over the term."),
    );
  }

  const actions = [
    { id: "exit", label: "Exit", align: "start", action: act("portal.openOpportunities", {}) },
    ...(step > 0 ? [{ id: "back", label: "Back", variant: "secondary", align: "end", action: act("quote.prevStep", { quoteId: qid, fromStep: { "@path": "/view/step" } }) }] : []),
    ...(step === 2 ? [{ id: "export", label: "Export", align: "end", menu: [{ label: "Create proposal", action: act("proposal.create", { quoteId: qid }) }] }] : []),
    ...(step < 2
      ? [{ id: "next", label: "Next", variant: "primary", align: "end", action: act("quote.nextStep", { quoteId: qid, fromStep: { "@path": "/view/step" } }) }]
      : editable ? [{ id: "submit", label: "Submit for approval", variant: "primary", align: "end", action: act("quote.submit", { quoteId: qid }) }] : []),
  ];

  return [
    { id: "root", component: "Column", children: ["crumbs", "headRow", "stepper", ...bodyIds, "bar"] },
    ...head,
    ...body,
    ...power,
    { id: "bar", component: "ActionBar", actions },
  ];
}

/** Open: a full surface. */
export function openMessages(q: Quote, opts: RenderOptions): A2uiServerMessage[] {
  const sid = surfaceId(q.id);
  return [
    { version: "1.0", createSurface: { surfaceId: sid, catalogId: CATALOG_IDS.salesV2 } },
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
