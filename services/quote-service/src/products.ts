// The product catalog the quote flow sells. ILLUSTRATIVE and fictitious (vendor "Tessera"). Products, ranges and
// rate factors are service logic: portals only render what the surface sends.
export interface Product {
  id: string;
  title: string;
  tag: string;
  family: string;
  line: string;
  description: string;
  /** Rack units of the base chassis. */
  rackUnits: number;
  /** Orderable capacity range (TB), and the sweet spot shown on the card. */
  min: number;
  max: number;
  lo: number;
  hi: number;
  /** Multiplier on the per-TB list rate. */
  rateFactor: number;
  /** SKU stem for the bill of materials. */
  sku: string;
}

export const PRODUCTS: Product[] = [
  { id: "tessarray-c70", title: "TessArray", tag: "//C70-R4", family: "TessArray", line: "Capacity", description: "Capacity-optimized all-flash block storage for VMware and databases.", rackUnits: 3, min: 100, max: 4200, lo: 100, hi: 1075, rateFactor: 1, sku: "TA-C70R4" },
  { id: "tessarray-x50", title: "TessArray", tag: "//X50-R4", family: "TessArray", line: "Performance", description: "Latency-first block storage for tier-1 databases.", rackUnits: 3, min: 50, max: 1500, lo: 50, hi: 400, rateFactor: 1.25, sku: "TA-X50R4" },
  { id: "tessblade-s200", title: "TessBlade", tag: "//S200", family: "TessBlade", line: "Unstructured", description: "Scale-out file and object storage for analytics and AI.", rackUnits: 5, min: 200, max: 4000, lo: 200, hi: 2000, rateFactor: 0.85, sku: "TB-S200" },
];
export const DEFAULT_PRODUCT = PRODUCTS[0].id;
export const productById = (id: string) => PRODUCTS.find((p) => p.id === id) ?? PRODUCTS[0];

export const CONNECTIVITY = [
  { value: "ETH", label: "Ethernet (25/100 GbE)" },
  { value: "FC", label: "Fibre Channel (32/64 Gb)" },
] as const;

/** Capacity steps of 25 TB within the product's range. */
export const CAPACITY_STEP_TB = 25;
export const validCapacity = (p: Product, tb: number) => Number.isInteger(tb) && tb % CAPACITY_STEP_TB === 0 && tb >= p.min && tb <= p.max;
