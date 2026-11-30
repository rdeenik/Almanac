// The only place the TCO rules live. ILLUSTRATIVE assumptions for the prototype; competitors are fictitious.
export const COMPETITORS = [
  { vendor: "Legacy baseline", models: ["Generic legacy array"] },
  { vendor: "Vendor B", models: ["Midrange M400", "Midrange M900"] },
  { vendor: "Vendor C", models: ["Hybrid H20"] },
] as const;

/** Per-model acquisition per TB, yearly support share, power (kW per 100 TB) and rack units per 100 TB. */
const MODEL: Record<string, { perTb: number; support: number; kwPer100: number; ruPer100: number }> = {
  "Generic legacy array": { perTb: 728, support: 0.2, kwPer100: 2.4, ruPer100: 4 },
  "Midrange M400": { perTb: 640, support: 0.18, kwPer100: 1.9, ruPer100: 3 },
  "Midrange M900": { perTb: 760, support: 0.17, kwPer100: 1.6, ruPer100: 2.5 },
  "Hybrid H20": { perTb: 560, support: 0.22, kwPer100: 2.8, ruPer100: 5 },
};
const KWH_PER_KW_YEAR = 8760 * 0.18; // $0.18 per kWh, PUE folded in
const RACK_UNIT_YEAR = 220;
const YEARS = 5;
const PURPLESTAR = { kwPer100: 0.9, ruPer100: 1.2 };

export interface Tco {
  rows: { item: string; ours: number; theirs: number }[];
  ours: number; theirs: number; saving: number;
}

/** `subscriptionTotal` is the caller's own price for the quote's term (net or partner), scaled to five years. */
export function tco(capacityTb: number, termMonths: number, subscriptionTotal: number, model: string): Tco {
  const m = MODEL[model] ?? MODEL["Generic legacy array"];
  const per100 = capacityTb / 100;
  const subscription = Math.round((subscriptionTotal / termMonths) * 12 * YEARS);
  const acquisition = Math.round(capacityTb * m.perTb);
  const rows = [
    { item: "Acquisition and subscription", ours: subscription, theirs: acquisition },
    { item: "Support, 5 years", ours: 0, theirs: Math.round(acquisition * m.support * YEARS) },
    { item: "Power and cooling", ours: Math.round(per100 * PURPLESTAR.kwPer100 * KWH_PER_KW_YEAR * YEARS), theirs: Math.round(per100 * m.kwPer100 * KWH_PER_KW_YEAR * YEARS) },
    { item: "Rack space", ours: Math.round(per100 * PURPLESTAR.ruPer100 * RACK_UNIT_YEAR * YEARS), theirs: Math.round(per100 * m.ruPer100 * RACK_UNIT_YEAR * YEARS) },
    { item: "Refresh and migration", ours: 0, theirs: Math.round(acquisition * 0.15) },
  ];
  const ours = rows.reduce((a, r) => a + r.ours, 0), theirs = rows.reduce((a, r) => a + r.theirs, 0);
  return { rows, ours, theirs, saving: theirs - ours };
}
