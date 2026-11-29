// sales/v2 and core/v1 1.1 renderer catalogs, ported from the reference build. The sales/v2 catalog is
// self-contained: the A2UI basic components (upstream web components, themed through --a2ui-* variables)
// plus the sales components below, which replace the basic ChoicePicker, Slider and CheckBox.
import type { Catalog } from "@a2ui/web_core/v1_0";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import type { ReactCatalogComponent } from "@a2ui/react";
import { Stepper } from "./components/Stepper";
import { ChoicePicker } from "./components/ChoicePicker";
import { OptionTable } from "./components/OptionTable";
import { PriceSummary } from "./components/PriceSummary";
import { StatRow } from "./components/StatRow";
import { Grid, Panel, Breadcrumbs, ActionBar, Dialog } from "./components/layout";
import { Badge, StatGrid, DataTable, ProductHeader, SummaryCardList } from "./components/display";
import { Slider, Field, CheckBox } from "./components/inputs";
import { ProductGrid } from "./components/ProductGrid";

/** sales/v2 components owned by the sales catalog (newest shapes). */
export const SALES_V2_COMPONENTS = {
  Stepper, ChoicePicker, OptionTable, PriceSummary, StatRow, Grid, Panel, Breadcrumbs, ActionBar, Badge,
  StatGrid, DataTable, Slider, Field, CheckBox, ProductHeader, ProductGrid, SummaryCardList, Dialog,
} as const;

/** Upstream basic catalog component names, in the published document's order. */
export const BASIC_NAMES = [...basicCatalog.components.keys()];

type AnyCatalog = Catalog<ReactCatalogComponent, any>;

/** The renderer catalog for sales/v2 2.0 under a given catalog ID (functions included). */
export function createSalesV2Catalog(catalogId: string): AnyCatalog {
  const own = new Set(Object.keys(SALES_V2_COMPONENTS));
  return basicCatalog.derive({
    catalogId,
    components: [...BASIC_NAMES.filter((n) => !own.has(n)), ...(Object.values(SALES_V2_COMPONENTS) as ReactCatalogComponent[])],
  }) as unknown as AnyCatalog;
}

/** Upstream basic implementations by name (core/v1 1.1 adds nine of them). */
export const basicComponent = (name: string) => basicCatalog.components.get(name) as unknown as ReactCatalogComponent;
