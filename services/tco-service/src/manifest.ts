import { CATALOG_IDS, TCO_ACTIONS } from "@purplestar/contracts";

/** 1.0.0: 5-year TCO comparison on sales/v2. 1.1.0: adds POST /elements (picker, chart, view parts for a host surface). 1.1.1: PurpleStar naming. */
export const TCO_VERSION = "1.1.1";
export const EXAMPLE_NAMES = ["tco-seller", "tco-customer", "tco-elements-partner"];

export function manifest(cfg: { serviceId: string; publicUrl: string; tokenIssuer: string }) {
  const base = cfg.publicUrl.replace(/\/$/, "");
  const iss = cfg.tokenIssuer.replace(/\/$/, "");
  return {
    schemaVersion: "1",
    id: cfg.serviceId,
    name: "TCO comparison",
    version: TCO_VERSION,
    description: "Illustrative 5-year total cost of ownership for a quote against a fictitious competitor model.",
    owner: { team: "Value Engineering", contact: "value-eng@example.com" },
    channel: "prod",
    health: `${base}/health`,
    personas: ["partner", "seller", "customer"],
    auth: {
      type: "oauth2-client-credentials",
      issuer: iss,
      tokenEndpoint: `${iss}/oauth/token`,
      scopes: { "tco:read": "Open TCO comparisons" },
      allowSandboxClients: true,
    },
    dataClassification: "illustrative",
    deprecated: false,
    interfaces: {
      a2ui: {
        endpoint: `${base}/a2ui`,
        catalogs: [{ id: CATALOG_IDS.salesV2, minVersion: "2.0" }],
        surfaces: [
          {
            id: "tco.compare",
            summary: "5-year TCO for one quote: headline figures (StatRow), a cost breakdown (DataTable) and, for partners and sellers, a competitor picker. Open it with tco.open { quoteId }; the picker sends tco.setCompetitor { quoteId, vendor, model }. The service reads the quote from sales.quote with the caller's token (which must also list sales.quote in its audience), so the comparison uses the caller's own price. Customers never get the picker. Hosts can also POST /elements { prefix, quoteId, parts: picker|chart|view, actionName, theme, capacityTb, termMonths, ownTotal, vendor?, model? } with the caller's token for ready-made parts to place in their own surface; the chart is an Image with an SVG data: URI themed from @purplestar/tokens.",
            inputs: { quoteId: "string", vendor: "string?", model: "string?" },
            outcomes: [],
            scopes: ["tco:read"],
            examples: EXAMPLE_NAMES.map((n) => `${base}/examples/${n}.json`),
          },
        ],
        actions: TCO_ACTIONS,
      },
    },
  };
}
