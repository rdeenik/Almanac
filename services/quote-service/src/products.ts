// The product catalog the quote flow sells. ILLUSTRATIVE and fictitious (vendor "PurpleStar"). Products, ranges and
// rate factors are service logic: portals only render what the surface sends.
import { CAPACITY_STEP_TB } from "@purplestar/contracts";

export interface Product {
  id: string;
  /** Family name shown as the product title. */
  title: "PurpleBlock" | "PurpleFile";
  family: "PurpleBlock" | "PurpleFile";
  /** Line (Xtreme, Perf, Stor, Blade) and generation (R5, R4): catalog filters. */
  line: string;
  generation: string;
  /** Model, e.g. "Stor65"; the tag is "//Stor65". */
  model: string;
  tag: string;
  description: string;
  /** Rack units of the base chassis. */
  rackUnits: number;
  /** Orderable capacity range (TB), and the sweet spot shown on the card (the catalog's capacity filter uses it). */
  min: number;
  max: number;
  lo: number;
  hi: number;
  /** Multiplier on the per-TB list rate. */
  rateFactor: number;
  /** SKU prefix ("PB" or "PF") and stem for the bill of materials. */
  prefix: "PB" | "PF";
  sku: string;
}

const P = (family: Product["family"], line: string, generation: string, model: string, rackUnits: number, range: [number, number, number, number], rateFactor: number, description: string): Product => {
  const prefix = family === "PurpleBlock" ? "PB" : "PF";
  return {
    id: `${family.toLowerCase()}-${model.toLowerCase()}`, title: family, family, line, generation, model, tag: `//${model}`, description, rackUnits,
    min: range[0], max: range[1], lo: range[2], hi: range[3], rateFactor, prefix, sku: `${prefix}-${model.toUpperCase()}`,
  };
};

export const PRODUCTS: Product[] = [
  P("PurpleBlock", "Xtreme", "R5", "Xtreme95", 5, [1000, 4200, 1000, 4200], 1.4, "Highest-performance block storage for consolidation at scale."),
  P("PurpleBlock", "Perf", "R5", "Perf75", 3, [250, 2000, 250, 2000], 1.3, "Latency-first block storage for tier-1 databases."),
  P("PurpleBlock", "Perf", "R4", "Perf45", 3, [100, 1500, 100, 400], 1.25, "Latency-first block storage for smaller tier-1 estates."),
  P("PurpleBlock", "Stor", "R4", "Stor65", 3, [100, 4200, 100, 1075], 1, "Capacity-optimized all-flash block storage for VMware and databases."),
  P("PurpleFile", "Blade", "R4", "Blade55", 5, [200, 4000, 200, 2000], 0.85, "Scale-out file and object storage for analytics and AI."),
];
// Quotes store the id. Ids from before the PurpleStar rename map onto today's products (two retired models onto Stor65).
export const LEGACY_PRODUCT_IDS: Record<string, string> = {
  "tessarray-xl170": "purpleblock-xtreme95", "tessarray-x90": "purpleblock-perf75", "tessarray-x50": "purpleblock-perf45",
  "tessarray-c70": "purpleblock-stor65", "tessarray-c90": "purpleblock-stor65", "tessarray-e70": "purpleblock-stor65", "tessblade-s200": "purplefile-blade55",
};
export const DEFAULT_PRODUCT = "purpleblock-stor65";
export const productById = (id: string) => PRODUCTS.find((p) => p.id === id) ?? PRODUCTS.find((p) => p.id === DEFAULT_PRODUCT)!;

/** The cheapest PurpleBlock whose orderable range fits the capacity, else the nearest range. */
export function productFor(capacityTb: number): Product {
  const fit = PRODUCTS.filter((p) => p.family === "PurpleBlock" && capacityTb >= p.min && capacityTb <= p.max).sort((a, b) => a.rateFactor - b.rateFactor);
  if (fit.length) return fit.find((p) => p.id === DEFAULT_PRODUCT) ?? fit[0];
  const dist = (p: Product) => (capacityTb < p.min ? p.min - capacityTb : capacityTb > p.max ? capacityTb - p.max : 0);
  return [...PRODUCTS].sort((a, b) => dist(a) - dist(b))[0];
}

export const CONNECTIVITY_LABEL = { ETH: "Ethernet (10/25 GbE)", FC: "Fibre Channel (16/32 Gb)" } as const;

export { CAPACITY_STEP_TB };
export const validCapacity = (p: Product, tb: number) => Number.isInteger(tb) && tb % CAPACITY_STEP_TB === 0 && tb >= p.min && tb <= p.max;
