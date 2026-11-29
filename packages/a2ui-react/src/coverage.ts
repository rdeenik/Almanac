import { CATALOG_IDS } from "@everpure/contracts";
import { CORE_COMPONENTS } from "./components/core.js";
import { SALES_COMPONENTS_1_0, SALES_COMPONENTS_1_1, SALES_COMPONENTS_1_2 } from "./components/sales.js";

type Impl = (typeof CORE_COMPONENTS)[number];

/** What this renderer implements: canonical catalog ID -> minor version -> components. */
export const IMPLEMENTED: Record<string, { name: string; major: number; versions: Record<string, Impl[]> }> = {
  [CATALOG_IDS.core]: { name: "core", major: 1, versions: { "1.0": CORE_COMPONENTS } },
  [CATALOG_IDS.sales]: { name: "sales", major: 1, versions: { "1.0": SALES_COMPONENTS_1_0, "1.1": SALES_COMPONENTS_1_1, "1.2": SALES_COMPONENTS_1_2 } },
};

const cmp = (a: string, b: string) => {
  const [a1, a2] = a.split(".").map(Number), [b1, b2] = b.split(".").map(Number);
  return a1 - b1 || a2 - b2;
};

/** Highest minor implemented per catalog. This is what package.json `a2ui.catalogs` declares. */
export const COVERAGE: Record<string, string> = Object.fromEntries(
  Object.entries(IMPLEMENTED).map(([id, c]) => [id, Object.keys(c.versions).sort(cmp).at(-1)!]),
);

/** Components for a catalog at the requested version (capped at what is implemented). */
export function componentsFor(id: string, version?: string): Impl[] | null {
  const c = IMPLEMENTED[id];
  if (!c) return null;
  const vs = Object.keys(c.versions).sort(cmp);
  const pick = version ? vs.filter((v) => cmp(v, version) <= 0).at(-1) : vs.at(-1);
  return pick ? c.versions[pick] : null;
}
