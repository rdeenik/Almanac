import { Catalog } from "@a2ui/web_core";
import type { ReactCatalogComponent } from "@a2ui/react";
import { CATALOG_IDS } from "@purplestar/contracts";
import { CORE_COMPONENTS } from "./components/core.js";
import { SALES_COMPONENTS_1_0, SALES_COMPONENTS_1_1, SALES_COMPONENTS_1_2 } from "./components/sales.js";
import { createSalesV2Catalog, basicComponent } from "./v2/catalogs.js";

type Impl = ReactCatalogComponent;

/** core/v1 1.1 adds the rest of the A2UI basic set, rendered by the upstream implementations. */
export const CORE_1_1_ADDED = ["Image", "Icon", "Video", "AudioPlayer", "Tabs", "Modal", "ChoicePicker", "Slider", "DateTimeInput"] as const;
const CORE_COMPONENTS_1_1: Impl[] = [...(CORE_COMPONENTS as Impl[]), ...CORE_1_1_ADDED.map(basicComponent)];

/** What this renderer implements: canonical catalog ID -> minor version -> catalog factory. */
export const IMPLEMENTED: Record<string, { name: string; major: number; versions: Record<string, (id: string) => Catalog<Impl>> }> = {
  [CATALOG_IDS.core]: { name: "core", major: 1, versions: { "1.0": plain(CORE_COMPONENTS as Impl[]), "1.1": plain(CORE_COMPONENTS_1_1) } },
  [CATALOG_IDS.sales]: { name: "sales", major: 1, versions: { "1.0": plain(SALES_COMPONENTS_1_0 as Impl[]), "1.1": plain(SALES_COMPONENTS_1_1 as Impl[]), "1.2": plain(SALES_COMPONENTS_1_2 as Impl[]) } },
  [CATALOG_IDS.salesV2]: { name: "sales", major: 2, versions: { "2.0": (id) => createSalesV2Catalog(id) as unknown as Catalog<Impl> } },
};

function plain(components: Impl[]) {
  return (id: string) => new Catalog<Impl>(id, "1.0", components);
}

const cmp = (a: string, b: string) => {
  const [a1, a2] = a.split(".").map(Number), [b1, b2] = b.split(".").map(Number);
  return a1 - b1 || a2 - b2;
};

/** Highest minor implemented per catalog. This is what package.json `a2ui.catalogs` declares. */
export const COVERAGE: Record<string, string> = Object.fromEntries(
  Object.entries(IMPLEMENTED).map(([id, c]) => [id, Object.keys(c.versions).sort(cmp).at(-1)!]),
);

function pickVersion(id: string, version?: string): string | null {
  const c = IMPLEMENTED[id];
  if (!c) return null;
  const vs = Object.keys(c.versions).sort(cmp);
  return (version ? vs.filter((v) => cmp(v, version) <= 0).at(-1) : vs.at(-1)) ?? null;
}

/** The renderer catalog for a catalog at the requested version (capped at what is implemented). */
export function catalogFor(id: string, version?: string): Catalog<Impl> | null {
  const v = pickVersion(id, version);
  return v ? IMPLEMENTED[id].versions[v](id) : null;
}

/** Components for a catalog at the requested version (capped at what is implemented). */
export function componentsFor(id: string, version?: string): Impl[] | null {
  const c = catalogFor(id, version);
  return c ? [...c.components.values()] : null;
}
