import { CATALOG_IDS, PROPOSAL_ACTIONS } from "@purplestar/contracts";

/**
 * 1.0.0: customer-facing proposal page on sales/v2.
 * 1.1.0: proposal.create returns a capability link to the proposal portal (signed, 30 days), stores it on the quote and
 *        extends the quote's proposal box with Open proposal (portal.openUrl); GET /proposals/:quoteId/data for the portal.
 */
export const PROPOSAL_VERSION = "1.1.0";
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
    personas: ["partner", "seller", "customer"],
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
            summary: "The customer proposal for one quote. proposal.create { quoteId } checks the caller may see the quote, signs a capability link to the proposal portal (valid 30 days), stores it on the quote with the caller's token (their quote:write decides), reports proposal.created { quoteId, url } and extends the quote surface's proposal box (ids proposalBox, proposalText, proposalBtn) with an Open proposal button that sends portal.openUrl { url }. The portal renders the page from GET /proposals/:quoteId/data, which only customer-persona callers may read. proposal.open { quoteId } still returns the A2UI page surface (proposal-<quoteId>) and the customer TCO surface. The service reads quotes and TCO with its own customer-persona credentials, so the page only ever holds customer prices.",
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
