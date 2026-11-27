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
    description: "Multi-step quote building with persona-aware pricing.",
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
        catalogs: [
          { id: CATALOG_IDS.core, minVersion: "1.0" },
          { id: CATALOG_IDS.sales, minVersion: salesCatalogMinVersion(cfg.powerSpace) },
        ],
        surfaces: [
          {
            id: "quote.builder",
            summary: "Three-step quote flow: configure (capacity, workload), term and options (priced option table), review and submit. Open it with the action quote.open and context { quoteId, step? }. Prices and visible fields depend on the caller's persona: sellers see discount and margin, partners see partner price only, customers see list and net. Callers with only quote:read get a read-only surface: they can move between steps, but edit controls and Submit are left out.",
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
