// The only place pricing rules live. ILLUSTRATIVE pricing for the prototype.
import type { Persona } from "@everpure/contracts";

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
    case "customer":
      return { capacityTb: p.capacityTb, termMonths: p.termMonths, listMonthly: p.listMonthly, listTotal: p.listTotal, netMonthly: p.netMonthly, netTotal: p.netTotal };
  }
}

/** Power and space estimate (illustrative): about 0.9 kW and 1.2 RU per 100 TB, plus controllers. */
export function powerAndSpace(capacityTb: number) {
  return { kw: Math.round((1.1 + capacityTb * 0.009) * 10) / 10, rackUnits: 3 + Math.ceil(capacityTb / 250) * 2 };
}
