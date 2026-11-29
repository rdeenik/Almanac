import { CATALOG_IDS, QUOTE_ACTIONS } from "@everpure/contracts";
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
            summary: "Guided quote flow on sales/v2: Catalog (product grid), Configure (product header, configuration and subscription panels with field, choice pickers, capacity slider and check box) and Quote Builder (bill of materials, priced capacity options, figures, price summary, summary card, Submit). Open it with the action quote.open and context { quoteId, step? }. Prices and visible fields depend on the caller's persona: sellers see discount and margin, partners see partner price only, customers see list and net. Callers with only quote:read get a read-only surface: inputs are disabled and Submit is left out. Exit and the breadcrumb send portal.openOpportunities and Export > Create proposal sends proposal.create; the host app handles both.",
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
