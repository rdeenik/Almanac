import { CATALOG_IDS, PROPOSAL_ACTIONS } from "@everpure/contracts";

/** 1.0.0: customer-facing proposal page on sales/v2. */
export const PROPOSAL_VERSION = "1.0.0";
export const EXAMPLE_NAMES = ["proposal-page"];

export function manifest(cfg: { serviceId: string; publicUrl: string; tokenIssuer: string }) {
  const base = cfg.publicUrl.replace(/\/$/, "");
  const iss = cfg.tokenIssuer.replace(/\/$/, "");
  return {
    schemaVersion: "1",
    id: cfg.serviceId,
    name: "Digital proposal",
    version: PROPOSAL_VERSION,
    description: "Customer-facing proposal page for a quote: customer prices and the 5-year TCO comparison, never partner price, discount, margin or the competitor picker.",
    owner: { team: "Sales Experience", contact: "sales-experience@example.com" },
    channel: "prod",
    health: `${base}/health`,
    personas: ["partner", "seller"],
    auth: {
      type: "oauth2-client-credentials",
      issuer: iss,
      tokenEndpoint: `${iss}/oauth/token`,
      scopes: { "proposal:read": "Open proposal pages", "proposal:write": "Create proposals" },
    },
    dataClassification: "illustrative",
    deprecated: false,
    interfaces: {
      a2ui: {
        endpoint: `${base}/a2ui`,
        catalogs: [{ id: CATALOG_IDS.salesV2, minVersion: "2.0" }],
        surfaces: [
          {
            id: "proposal.page",
            summary: "The proposal page for one quote, meant for the customer, best shown in the proposal theme. proposal.create { quoteId } checks that the caller may see the quote and reports the outcome proposal.created { quoteId }; the app decides where to show the page. proposal.open { quoteId } returns the page surface (proposal-<quoteId>) plus the customer TCO surface (tco-<quoteId>). The service reads the quote and TCO with its own customer-persona credentials, so the page only ever holds customer prices.",
            inputs: { quoteId: "string" },
            outcomes: ["proposal.created"],
            scopes: ["proposal:read", "proposal:write"],
            examples: EXAMPLE_NAMES.map((n) => `${base}/examples/${n}.json`),
          },
        ],
        actions: PROPOSAL_ACTIONS,
      },
    },
  };
}
