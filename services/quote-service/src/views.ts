// Persona-filtered view data for the quote flow. PERSONA RULES LIVE HERE: fields a persona can't see are never
// computed into its payload. Sellers see list, discounts, net and margin; partners see list and the partner price;
// customers see list and the customer price (partner price plus the partner margin, see pricing.ts).
import { DEMO_OPPORTUNITIES, FIELDS, PRICING_DISCLAIMER, fieldLabel, installRows, toFormValue, type Persona } from "@purplestar/contracts";
import { breakdown, customerLines, powerAndSpace, price, schedule, type Breakdown, type QuoteLine } from "./pricing.js";
import { PRODUCTS, productById, type Product } from "./products.js";
import type { Quote } from "./store.js";
import type { TcoElements } from "./tco-client.js";

export interface ViewCtx {
  q: Quote;
  persona: Persona;
  /** 1 Catalog, 2 Configure, 3 Quote Builder. */
  step: number;
  powerSpace: boolean;
  /** False for callers without quote:write (or once the quote is submitted): inputs are locked, no edit actions. */
  canWrite: boolean;
  notice?: string;
  /** The TCO dialog's parts from sales.tco (Quote Builder only); null when unavailable. */
  tcoEl?: TcoElements | null;
}

const usd2 = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${n.toFixed(2)}%`;
const num = (n: number) => n.toLocaleString("en-US");

export const breakdownOf = (q: Quote, product = productById(q.productId)): Breakdown =>
  breakdown({
    capacityTb: q.capacityTb, termMonths: q.termMonths, rateFactor: product.rateFactor, prefix: product.prefix, model: product.model, generation: product.generation, rackUnits: product.rackUnits,
    connectivity: q.connectivity, dcPower: q.dcPower, supportTier: q.supportTier, subscriptionLevel: q.subscriptionLevel, installService: q.installService,
  });

/** The total this persona works with: net (seller), partner price (partner), customer price (customer). */
export function personaTotal(q: Quote, persona: Persona, b = breakdownOf(q)) {
  return persona === "customer" ? customerLines(b).total : b.totals.net;
}

// ---- Quote Builder line table ----
const col = (key: string, label: string, end = true) => ({ key, label, ...(end ? { align: "end" as const } : {}) });
export function lineColumns(persona: Persona) {
  const head = [{ key: "no", label: "", width: "48px" }, col("sku", "Product Name", false), col("qty", "QTY"), col("term", "Terms (mo)"), col("unitList", "Unit List Price")];
  if (persona === "seller")
    return [...head, col("contractual", "Contractual Discount"), col("additional", "Additional Discount"), col("totalPct", "Total Discount"), col("unitNet", "Unit Net Price"), col("credits", "Total Credits"), col("netTotal", "Net Total")];
  if (persona === "partner") return [...head, col("unitNet", "Unit Partner Price"), col("netTotal", "Partner Total")];
  return [...head, col("unitNet", "Unit Net Price"), col("netTotal", "Net Total")];
}

export function lineRows(b: Breakdown, persona: Persona) {
  if (persona === "customer") {
    const c = customerLines(b);
    const group = b.lines.find((l) => l.kind === "group")!;
    return [
      { id: group.id, kind: "group", cells: { no: group.no, sku: group.sku } },
      ...c.lines.map((l) => ({ id: l.id, kind: l.kind, cells: { no: l.no, sku: l.sku, qty: num(l.qty), term: l.termMonths ?? "", unitList: usd2(l.unitList), unitNet: usd2(l.unitPrice), netTotal: usd2(l.lineTotal) } })),
    ];
  }
  return b.lines.map((l: QuoteLine) => {
    if (l.kind === "group") return { id: l.id, kind: "group", cells: { no: l.no, sku: l.sku } };
    const cells: Record<string, string | number> = { no: l.no, sku: l.sku, qty: num(l.qty ?? 0), term: l.termMonths ?? "", unitList: usd2(l.unitList ?? 0), unitNet: usd2(l.unitNet ?? 0), netTotal: usd2(l.netTotal ?? 0) };
    if (persona === "seller") Object.assign(cells, { contractual: pct(b.contractualPct), additional: pct(b.additionalPct), totalPct: pct(b.totalPct), credits: usd2(0) });
    return { id: l.id, kind: l.kind, cells };
  });
}

/** The StatGrid on the Quote Builder. */
export function stats(q: Quote, persona: Persona, b = breakdownOf(q)) {
  if (persona === "seller") {
    const tag = pct(b.totalPct);
    return [
      { label: "List Amount", value: usd2(b.totals.list) }, { label: "Net Amount", value: usd2(b.totals.net) }, { label: "Blended Discount", value: tag },
      { label: "Total HW", value: usd2(b.totals.hardware), tag }, { label: "Total Subscription", value: usd2(b.totals.subscription), tag }, { label: "Total Services", value: usd2(b.totals.services), tag },
      { label: "Seller Margin", value: `${b.marginPct}%` },
    ];
  }
  if (persona === "partner")
    return [
      { label: "List Amount", value: usd2(b.totals.list) }, { label: "Partner Amount", value: usd2(b.totals.net) },
      { label: "Total HW", value: usd2(b.totals.hardware) }, { label: "Total Subscription", value: usd2(b.totals.subscription) }, { label: "Total Services", value: usd2(b.totals.services) },
    ];
  const c = customerLines(b);
  const by = (cat: string) => c.lines.filter((l) => b.lines.find((x) => x.id === l.id)?.category === cat).reduce((s, l) => s + Math.round(l.lineTotal * 100), 0) / 100;
  return [
    { label: "List Amount", value: usd2(b.totals.list) }, { label: "Net Amount", value: usd2(c.total) },
    { label: "Total HW", value: usd2(by("hardware")) }, { label: "Total Subscription", value: usd2(by("subscription")) }, { label: "Total Services", value: usd2(by("services")) },
  ];
}

// ---- Catalog cards: a "from" price per persona, at the low end of each product's sweet spot ----
export function productCards(persona: Persona, termMonths: number) {
  return PRODUCTS.map((p: Product) => {
    const b = breakdown({ capacityTb: p.lo, termMonths, rateFactor: p.rateFactor });
    const monthly = (persona === "customer" ? customerLines(b).total : b.totals.net) / termMonths;
    return {
      id: p.id, title: p.title, tag: p.tag,
      stats: [{ label: "Rack Units", value: String(p.rackUnits) }],
      range: { label: "Usable Capacity", lo: p.lo, hi: p.hi, min: 100, max: 4200 },
      priceLabel: persona === "partner" ? "Partner price from / month" : "Net price from / month",
      price: usd2(Math.round(monthly * 100) / 100),
      facets: { skuType: "Products", family: p.family, line: p.line, generation: p.generation },
    };
  });
}

function specs(p: Product, q: Quote) {
  const ps = powerAndSpace(q.capacityTb);
  const w = Math.round(ps.kw * 1000);
  return [
    { label: "Rack Units", value: String(p.rackUnits) }, { label: "Usable Capacity", value: `${num(q.capacityTb)} TB` },
    { label: "Nominal Power", value: `${num(w)} W` }, { label: "Peak Power", value: `${num(Math.round(w * 1.4))} W` },
    { label: "Encryption", value: "Encrypted" }, { label: "DFM", value: `75 TB × ${Math.ceil(q.capacityTb / 75)}` },
    { label: "Chassis Count", value: "1" }, { label: "Shelf Count", value: String(Math.max(0, Math.ceil(q.capacityTb / 1500) - 1)) },
    { label: "Chassis Generation", value: p.generation === "R5" ? "G2" : "G1" },
  ];
}

function adapters(q: Quote) {
  const fc = q.connectivity === "FC";
  return {
    status: "2 of 6 slots in use for factory-installed adapters, 8 of 8 optical ports in use.",
    rows: [
      { id: "ad", kind: "group", cells: { type: "Adapter", connectivity: q.connectivity, speed: fc ? "16/32G" : "10/25G", range: "Default included", qty: 2 } },
      { id: "ad1", kind: "sub", cells: { type: "Optics", connectivity: q.connectivity, speed: fc ? "32G" : "10G", range: "Short", qty: 4 } },
      { id: "ad2", kind: "sub", cells: { type: "Optics", connectivity: q.connectivity, speed: fc ? "16G" : "25G", range: "Short", qty: 4 } },
    ],
  };
}

/** Site card on Configure: the appliance with its hardware lines and its subscription and services lines, persona-priced. */
function siteCards(q: Quote, p: Product, b: Breakdown, persona: Persona) {
  const priced = persona === "customer"
    ? new Map(customerLines(b).lines.map((l) => [l.id, l.lineTotal]))
    : new Map(b.lines.filter((l) => l.kind !== "group").map((l) => [l.id, l.netTotal ?? 0]));
  const items = b.lines.filter((l) => l.kind !== "group");
  const hw = items.filter((l) => l.category === "hardware");
  const sum = (ls: QuoteLine[]) => ls.reduce((s, l) => s + Math.round((priced.get(l.id) ?? 0) * 100), 0) / 100;
  return [{
    id: "a1", subtitle: "Appliance 1", title: p.title, tag: p.tag, qty: 1, price: usd2(sum(items)),
    groups: [
      { title: "Hardware", lines: hw.map((l) => ({ sku: l.sku, qty: l.qty ?? 0, price: usd2(priced.get(l.id) ?? 0) })) },
      { title: q.subscriptionLevel, lines: items.filter((l) => l.category !== "hardware").map((l) => ({ sku: l.sku, qty: l.qty ?? 0, term: `${l.termMonths} mo`, price: usd2(priced.get(l.id) ?? 0) })) },
    ],
  }];
}

const STATUS_LABEL = { draft: "Draft", pending: "Pending approval", approved: "Approved" } as const;
const APPROVAL_LABEL = { draft: "Approval: not submitted", pending: "Approval: 0 of 1", approved: "Approval: 1 of 1" } as const;

/** Service-owned display data (`/view`). Replaced on every response. */
export function viewModel(c: ViewCtx) {
  const { q, persona } = c;
  const p = productById(q.productId);
  const b = breakdownOf(q, p);
  const total = personaTotal(q, persona, b);
  const opp = DEMO_OPPORTUNITIES.find((o) => o.id === q.opportunityId);
  const ps = powerAndSpace(q.capacityTb);
  const ad = adapters(q);
  return {
    quoteId: q.id, title: q.name, step: c.step, stepIndex: c.step - 1, notice: c.notice ?? "",
    status: q.status, statusLabel: STATUS_LABEL[q.status], approvalLabel: APPROVAL_LABEL[q.status], locked: !c.canWrite || q.status !== "draft",
    oppLabel: opp ? `${q.opportunityId} · ${opp.name}` : q.opportunityId, account: opp?.account ?? q.opportunityId,
    // Step 1 Catalog
    products: productCards(persona, q.termMonths), cart: "Cart: 1",
    // Step 2 Configure
    productName: p.title, productTag: p.tag, specs: specs(p, q),
    adapterStatus: ad.status, adapterRows: ad.rows,
    nrRows: [
      { id: "nr1", kind: "item", cells: { type: "Storage module", level: q.subscriptionLevel, qty: Math.ceil(q.capacityTb / 75) } },
      { id: "nr2", kind: "item", cells: { type: "Controller", level: q.subscriptionLevel, qty: 2 } },
    ],
    installRows: installRows(),
    siteCards: siteCards(q, p, b, persona),
    ...(c.powerSpace ? { power: [{ label: "Estimated power", value: `${ps.kw} kW` }, { label: "Rack space", value: `${ps.rackUnits} RU` }] } : {}),
    // Step 3 Quote Builder
    stats: stats(q, persona, b),
    lineRows: lineRows(b, persona),
    applianceMeta: [
      { label: "Subscription", value: q.subscriptionLevel }, { label: "Term", value: `${q.termMonths} months` }, { label: "Capacity", value: `${num(q.capacityTb)} TB` },
      { label: "Workload", value: fieldLabel("workload", q.workload) }, { label: "Billing Frequency", value: q.billingFrequency }, { label: "Bundle QTY", value: "1" }, { label: "Total", value: usd2(total) },
    ],
    scheduleText: q.scheduleGenerated ? schedule(q.billingFrequency, q.termMonths, total).label : "No schedule yet. Generate one for the billing frequency.",
    documentsCount: q.proposalUrl ? 1 : 0,
    disclaimer: PRICING_DISCLAIMER,
  };
}

/** What a customer pays, for the customer persona only (REST): lines, total and the facts the proposal shows. */
export function customerView(q: Quote) {
  const b = breakdownOf(q);
  const c = customerLines(b);
  return {
    lines: [{ id: "g-1", kind: "group", sku: b.lines[0].sku }, ...c.lines.map((l) => ({ id: l.id, kind: l.kind, sku: l.sku, qty: l.qty, termMonths: l.termMonths ?? null, unitPrice: l.unitPrice, lineTotal: l.lineTotal }))],
    total: c.total,
    facts: [
      { label: "Capacity", value: `${num(q.capacityTb)} TB` }, { label: "Term", value: `${q.termMonths} months` },
      { label: "Subscription", value: q.subscriptionLevel }, { label: "Billing", value: q.billingFrequency },
    ],
  };
}

/** Client-owned inputs (`/form`), seeded from the quote. Sent again only when the service normalised a value. */
export function formModel(q: Quote) {
  const out: Record<string, unknown> = { product: q.productId, name: q.name, expiresOn: q.expiresOn };
  const stored = q as unknown as Record<string, unknown>;
  for (const f of FIELDS) if (f.quoteKey) out[f.key] = toFormValue(f, stored[f.quoteKey]);
  return out;
}

/** Client-only catalog state (`/ui`): filters and view mode. Never sent to the service. */
export const uiModel = (q: Quote) => ({ query: "", skuType: [], family: [], line: [], generation: [], capacity: q.capacityTb, unit: ["Usable TB"], layout: ["grid"] });

/** Persona price for the REST API and the chat (same rules as the surface). */
export { price };
