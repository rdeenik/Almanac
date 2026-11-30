// The product catalog the quote flow sells. ILLUSTRATIVE and fictitious (vendor "Tessera"). Products, ranges and
// rate factors are service logic: portals only render what the surface sends.
import { CAPACITY_STEP_TB } from "@everpure/contracts";

export interface Product {
  id: string;
  /** Family name shown as the product title. */
  title: "TessArray" | "TessBlade";
  family: "TessArray" | "TessBlade";
  /** Line letter (XL, X, C, E, S) and generation (R5, R4, R3): catalog filters. */
  line: string;
  generation: string;
  /** Model, e.g. "C70-R4"; the tag is "//C70-R4". */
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
  /** SKU prefix ("TA" or "TB") and stem for the bill of materials. */
  prefix: "TA" | "TB";
  sku: string;
}

const P = (family: Product["family"], line: string, generation: string, model: string, rackUnits: number, range: [number, number, number, number], rateFactor: number, description: string): Product => ({
  id: `${family.toLowerCase()}-${model.split("-")[0].toLowerCase()}`, title: family, family, line, generation, model, tag: `//${model}`, description, rackUnits,
  min: range[0], max: range[1], lo: range[2], hi: range[3], rateFactor, prefix: family === "TessArray" ? "TA" : "TB", sku: `${family === "TessArray" ? "TA" : "TB"}-${model.replace("-", "")}`,
});

export const PRODUCTS: Product[] = [
  P("TessArray", "XL", "R5", "XL170-R5", 5, [1000, 4200, 1000, 4200], 1.4, "Highest-performance block storage for consolidation at scale."),
  P("TessArray", "X", "R5", "X90-R5", 3, [250, 2000, 250, 2000], 1.3, "Latency-first block storage for tier-1 databases."),
  P("TessArray", "X", "R4", "X50-R4", 3, [100, 1500, 100, 400], 1.25, "Latency-first block storage for smaller tier-1 estates."),
  P("TessArray", "C", "R5", "C90-R5", 3, [450, 4200, 450, 4200], 0.95, "Capacity-optimized all-flash for large VMware estates."),
  P("TessArray", "C", "R4", "C70-R4", 3, [100, 4200, 100, 1075], 1, "Capacity-optimized all-flash block storage for VMware and databases."),
  P("TessArray", "E", "R3", "E70-R3", 3, [600, 4000, 600, 4000], 0.8, "Economy all-flash for backup and secondary copies."),
  P("TessBlade", "S", "R4", "S200-R4", 5, [200, 4000, 200, 2000], 0.85, "Scale-out file and object storage for analytics and AI."),
];
// Ids (tessarray-c70, tessarray-x50, tessblade-s200, ...) stay stable across versions: quotes store them.
export const DEFAULT_PRODUCT = "tessarray-c70";
export const productById = (id: string) => PRODUCTS.find((p) => p.id === id) ?? PRODUCTS.find((p) => p.id === DEFAULT_PRODUCT)!;

/** The cheapest TessArray whose orderable range fits the capacity, else the nearest range. */
export function productFor(capacityTb: number): Product {
  const fit = PRODUCTS.filter((p) => p.family === "TessArray" && capacityTb >= p.min && capacityTb <= p.max).sort((a, b) => a.rateFactor - b.rateFactor);
  if (fit.length) return fit.find((p) => p.id === DEFAULT_PRODUCT) ?? fit[0];
  const dist = (p: Product) => (capacityTb < p.min ? p.min - capacityTb : capacityTb > p.max ? capacityTb - p.max : 0);
  return [...PRODUCTS].sort((a, b) => dist(a) - dist(b))[0];
}

export const CONNECTIVITY_LABEL = { ETH: "Ethernet (10/25 GbE)", FC: "Fibre Channel (16/32 Gb)" } as const;

export { CAPACITY_STEP_TB };
export const validCapacity = (p: Product, tb: number) => Number.isInteger(tb) && tb % CAPACITY_STEP_TB === 0 && tb >= p.min && tb <= p.max;
