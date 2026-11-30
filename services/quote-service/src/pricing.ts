// The only place pricing rules live. ILLUSTRATIVE pricing for the prototype.
import type { Persona } from "@purplestar/contracts";

/** List rate per TB per month by term. */
export const LIST_RATE_PER_TB_MONTH: Record<number, number> = { 12: 16, 36: 14, 60: 12.5 };
export const VOLUME_BREAK_TB = 500;
export const VOLUME_BREAK_PCT = 10;
/** Net and partner price are 70% of list. */
export const NET_FACTOR = 0.7;

export interface Price {
  capacityTb: number;
  termMonths: number;
  /** List per month after the volume break. */
  listMonthly: number;
  listTotal: number;
  volumeBreakPct: number;
  discountPct: number;
  netMonthly: number;
  netTotal: number;
  marginPct: number;
  /** The product's rate factor this was priced with. */
  rateFactor: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** `rateFactor` comes from the product (products.ts); 1 is the reference product. */
export function price(capacityTb: number, termMonths: number, rateFactor = 1): Price {
  const base = LIST_RATE_PER_TB_MONTH[termMonths];
  const rate = base === undefined ? undefined : base * rateFactor;
  if (rate === undefined) throw new Error(`Unsupported term ${termMonths}`);
  if (!Number.isFinite(capacityTb) || capacityTb <= 0 || capacityTb > 100_000) throw new Error("Capacity out of range");
  const volumeBreakPct = capacityTb >= VOLUME_BREAK_TB ? VOLUME_BREAK_PCT : 0;
  const listMonthly = round2(capacityTb * rate * (1 - volumeBreakPct / 100));
  const netMonthly = round2(listMonthly * NET_FACTOR);
  return {
    capacityTb,
    termMonths,
    listMonthly,
    listTotal: round2(listMonthly * termMonths),
    volumeBreakPct,
    discountPct: Math.round((1 - NET_FACTOR) * 100),
    netMonthly,
    netTotal: round2(netMonthly * termMonths),
    marginPct: Math.max(30, 44 - Math.floor(capacityTb / 100)),
    rateFactor,
  };
}

/**
 * What each persona may see. Fields not listed are removed before sending, never hidden by an app.
 * - seller: everything, including discount and margin
 * - partner: partner price only
 * - customer: list and net only
 */
export function priceForPersona(p: Price, persona: Persona): Record<string, number> {
  switch (persona) {
    case "seller":
      return { capacityTb: p.capacityTb, termMonths: p.termMonths, listMonthly: p.listMonthly, listTotal: p.listTotal, volumeBreakPct: p.volumeBreakPct, discountPct: p.discountPct, netMonthly: p.netMonthly, netTotal: p.netTotal, marginPct: p.marginPct };
    case "partner":
      return { capacityTb: p.capacityTb, termMonths: p.termMonths, partnerMonthly: p.netMonthly, partnerTotal: p.netTotal };
    case "customer": {
      // The customer's net is the customer price (partner price plus the partner margin), never the partner price.
      const b = breakdown({ capacityTb: p.capacityTb, termMonths: p.termMonths, rateFactor: p.rateFactor });
      const c = customerLines(b).total;
      return { capacityTb: p.capacityTb, termMonths: p.termMonths, listMonthly: round2(b.totals.list / p.termMonths), listTotal: b.totals.list, netMonthly: round2(c / p.termMonths), netTotal: c };
    }
  }
}

/** Power and space estimate (illustrative): about 0.9 kW and 1.2 RU per 100 TB, plus controllers. */
export function powerAndSpace(capacityTb: number) {
  return { kw: Math.round((1.1 + capacityTb * 0.009) * 10) / 10, rackUnits: 3 + Math.ceil(capacityTb / 250) * 2 };
}

// ---------- Quote Builder line items: one decomposition of the SAME totals as price() ----------

export interface BreakdownInput {
  capacityTb: number;
  termMonths: number;
  rateFactor?: number;
  prefix?: "PB" | "PF";
  model?: string;
  generation?: string;
  rackUnits?: number;
  connectivity?: "ETH" | "FC";
  dcPower?: boolean;
  supportTier?: string;
  subscriptionLevel?: string;
  installService?: string;
}

export interface QuoteLine {
  id: string;
  no: string;
  kind: "group" | "item" | "sub";
  sku: string;
  category?: "hardware" | "subscription" | "services";
  qty?: number;
  termMonths?: number;
  unitList?: number;
  unitNet?: number;
  listTotal?: number;
  netTotal?: number;
}

export interface Breakdown {
  lines: QuoteLine[];
  /** list = before any discount; net = the seller's net, which is also the partner price. */
  totals: { list: number; net: number; hardware: number; subscription: number; services: number };
  contractualPct: number;
  additionalPct: number;
  totalPct: number;
  marginPct: number;
}

const CATEGORY_WEIGHT = { hardware: 0.34, subscription: 0.56, services: 0.1 } as const;
type Cat = keyof typeof CATEGORY_WEIGHT;

export function breakdown(i: BreakdownInput): Breakdown {
  const p = price(i.capacityTb, i.termMonths, i.rateFactor ?? 1);
  const rate = LIST_RATE_PER_TB_MONTH[i.termMonths] * (i.rateFactor ?? 1);
  const totalList = round2(i.capacityTb * rate * i.termMonths);
  const totalNet = p.netTotal;
  const pre = i.prefix ?? "PB", model = (i.model ?? "Stor65").toUpperCase(), gen = i.generation ?? "R4", ru = i.rackUnits ?? 3;
  const m = model.replace("-", "");
  const io = i.connectivity === "FC" ? "FC" : "ETH";
  type Item = { no: string; kind: QuoteLine["kind"]; sku: string; qty: number; term?: number; cat: Cat; w: number };
  const hw: Item[] = [
    { no: "1.1", kind: "sub", sku: `CHASS-G2-${pre}-${ru}RU`, qty: 1, cat: "hardware", w: 0.18 },
    { no: "1.2", kind: "sub", sku: `CNTLR-${pre}-${model.split("-")[0]}-${io}-${gen}`, qty: 2, cat: "hardware", w: 0.3 },
    { no: "1.3", kind: "sub", sku: `${pre}-PSU-2000W-${i.dcPower ? "DC" : "AC"}`, qty: 2, cat: "hardware", w: 0.02 },
    { no: "1.4", kind: "sub", sku: "DFM-0075TB-G4", qty: Math.ceil(i.capacityTb / 75), cat: "hardware", w: 0.34 },
    { no: "1.5", kind: "sub", sku: `${pre}-${m}-CAP-LIC`, qty: i.capacityTb, cat: "hardware", w: 0.08 },
    { no: "2", kind: "item", sku: io === "FC" ? `NIC-${pre}-FC32-2P` : `NIC-${pre}-ETH-025G-4P`, qty: 2, cat: "hardware", w: 0.05 },
    { no: "3", kind: "item", sku: io === "FC" ? `SFP-${pre}-FC32-SR` : `SFP-${pre}-ETH-025G-SR`, qty: 8, cat: "hardware", w: 0.03 },
  ];
  const items: Item[] = [
    ...hw,
    { no: "4", kind: "item", sku: `${pre}-${m}-1TB-1MO-${i.supportTier === "Standard" ? "STD" : i.supportTier === "Premium Plus" ? "PRP" : "PRM"}-${(i.subscriptionLevel ?? "").endsWith("Foundation") ? "FND" : "FVR"}`, qty: i.capacityTb, term: i.termMonths, cat: "subscription", w: 1 },
    { no: "5", kind: "item", sku: i.installService === "install-remote" ? `PS-${pre}-INST-REMOTE` : `PS-${pre}-INST-ONSITE`, qty: 1, term: i.termMonths, cat: "services", w: 1 },
  ];
  const split = (total: number) => {
    const out = { hardware: round2(total * CATEGORY_WEIGHT.hardware), services: round2(total * CATEGORY_WEIGHT.services), subscription: 0 };
    out.subscription = round2(total - out.hardware - out.services);
    return out;
  };
  const catList = split(totalList), catNet = split(totalNet);
  const list: Record<string, number> = {}, net: Record<string, number> = {};
  for (const c of Object.keys(CATEGORY_WEIGHT) as Cat[]) {
    const mine = items.filter((x) => x.cat === c);
    let usedL = 0, usedN = 0;
    mine.forEach((x, idx) => {
      const last = idx === mine.length - 1;
      list[x.no] = last ? round2(catList[c] - usedL) : round2(catList[c] * x.w);
      net[x.no] = last ? round2(catNet[c] - usedN) : round2(catNet[c] * x.w);
      usedL += list[x.no];
      usedN += net[x.no];
    });
  }
  const mk = (x: Item): QuoteLine => ({
    id: `l-${x.no}`, no: x.no, kind: x.kind, sku: x.sku, category: x.cat, qty: x.qty, termMonths: x.term,
    unitList: round2(list[x.no] / x.qty), unitNet: round2(net[x.no] / x.qty), listTotal: list[x.no], netTotal: net[x.no],
  });
  const contractualPct = p.volumeBreakPct, additionalPct = p.discountPct;
  return {
    lines: [{ id: "g-1", no: "1", kind: "group", sku: `${pre}-${m}-CTO` }, ...items.map(mk)],
    totals: { list: totalList, net: totalNet, hardware: catNet.hardware, subscription: catNet.subscription, services: catNet.services },
    contractualPct, additionalPct, totalPct: round2((1 - (1 - contractualPct / 100) * (1 - additionalPct / 100)) * 100), marginPct: p.marginPct,
  };
}

/**
 * ILLUSTRATIVE default partner margin on top of the partner price, giving the CUSTOMER price. A service-side constant:
 * no payload carries it or the partner price, so a customer can derive neither.
 */
export const PARTNER_MARGIN_PCT = 10;
/** Customer unit price: partner unit price plus the partner margin, rounded half up to the cent (integer cents). */
export const customerUnitPrice = (partnerUnit: number) => Math.round((Math.round(partnerUnit * 100) * (100 + PARTNER_MARGIN_PCT)) / 100) / 100;

export interface CustomerLine { id: string; no: string; kind: "item" | "sub"; sku: string; qty: number; termMonths?: number; unitList: number; unitPrice: number; lineTotal: number }

/** What the customer pays, per line and in total (the sum of the line totals, in cents, so it always adds up). */
export function customerLines(b: Breakdown): { lines: CustomerLine[]; total: number } {
  let cents = 0;
  const lines: CustomerLine[] = [];
  for (const l of b.lines) {
    if (l.kind === "group") continue;
    const qty = l.qty ?? 0;
    const unitPrice = customerUnitPrice(l.unitNet ?? 0);
    const lineCents = Math.round(unitPrice * 100) * qty;
    cents += lineCents;
    lines.push({ id: l.id, no: l.no, kind: l.kind === "sub" ? "sub" : "item", sku: l.sku, qty, termMonths: l.termMonths, unitList: l.unitList ?? 0, unitPrice, lineTotal: lineCents / 100 });
  }
  return { lines, total: cents / 100 };
}

/** Payment schedule for a billing frequency over the term. */
export function schedule(billingFrequency: string, termMonths: number, total: number) {
  const per = ({ Monthly: 1, Quarterly: 3, Annual: 12, "One-time": termMonths } as Record<string, number>)[billingFrequency] ?? 1;
  const payments = Math.max(1, Math.round(termMonths / per));
  const amount = round2(total / payments);
  const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return { payments, amount, label: payments === 1 ? `1 payment of ${usd(amount)}` : `${payments} ${billingFrequency.toLowerCase()} payments of ${usd(amount)}` };
}
