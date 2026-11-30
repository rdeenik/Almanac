import { CATALOG_IDS, QUOTE_ACTIONS } from "@purplestar/contracts";
import { serviceVersion, salesCatalogMinVersion } from "./version.js";

export interface ServiceConfig {
  serviceId: string;
  publicUrl: string;
  /** Token issuer and JWKS live in configuration, so moving off Almanac is a config change. */
  tokenIssuer: string;
  jwksUrl: string;
  powerSpace: boolean;
}

export const EXAMPLE_NAMES = [1, 2, 3].flatMap((step) => (["partner", "seller", "customer"] as const).map((p) => `quote-builder-step${step}-${p}`));

export function manifest(cfg: ServiceConfig) {
  const base = cfg.publicUrl.replace(/\/$/, "");
  const iss = cfg.tokenIssuer.replace(/\/$/, "");
  return {
    schemaVersion: "1",
    id: cfg.serviceId,
    name: "Quote builder",
    version: serviceVersion(cfg.powerSpace),
    description: "Guided quote flow with a product catalog and persona-aware pricing.",
    owner: { team: "CPQ", contact: "cpq-team@example.com" },
    channel: "prod",
    health: `${base}/health`,
    personas: ["partner", "seller", "customer"],
    auth: {
      type: "oauth2-client-credentials",
      issuer: iss,
      tokenEndpoint: `${iss}/oauth/token`,
      scopes: { "quote:read": "Open and view quotes", "quote:write": "Change and submit quotes" },
      allowSandboxClients: true,
    },
    dataClassification: "illustrative",
    deprecated: false,
    interfaces: {
      a2ui: {
        endpoint: `${base}/a2ui`,
        catalogs: [{ id: CATALOG_IDS.salesV2, minVersion: salesCatalogMinVersion(cfg.powerSpace) }],
        surfaces: [
          {
            id: "quote.builder",
            summary: "Guided quote flow on sales/v2, steps 1-3. 1 Catalog: search, view toggle and filters bound to a ProductGrid. 2 Configure: product, Subscription and Professional Services panels plus a Sites SummaryCardList. 3 Quote Builder: status badges, Documents dialog, name, expiry and billing, persona StatGrid, payment schedule and the line DataTable. Open with quote.open { quoteId, step? }. Data model: /form (inputs), /ui (catalog filters, never sent back), /view (service data); edits return data-only updates. Sellers see discounts, net and margin; partners see list and partner price; customers see list and customer price. quote:read-only callers get a locked surface without edits, Save or Submit. Exit and the middle crumb send portal.openOpportunity { opportunityId }; Create proposal sends proposal.create. Submit reports quote.submitted; the demo approves it 2 seconds later.",
            inputs: { opportunityId: "string", quoteId: "string?" },
            outcomes: ["quote.created", "quote.submitted"],
            scopes: ["quote:read", "quote:write"],
            examples: EXAMPLE_NAMES.map((n) => `${base}/examples/${n}.json`),
          },
        ],
        actions: QUOTE_ACTIONS,
      },
      api: { openapi: `${base}/openapi.json` },
    },
  };
}
