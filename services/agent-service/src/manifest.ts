import { CATALOG_IDS, AGENT_ACTIONS } from "@everpure/contracts";

/** 2.0.0: chat replies on catalog sales/v2 (same OptionTable as the quote flow); Open quote goes to the Quote Builder. */
export const AGENT_VERSION = "2.0.0";
export const EXAMPLE_NAMES = ["chat-sizing-seller", "chat-sizing-partner", "chat-help"];

export function manifest(cfg: { serviceId: string; publicUrl: string; tokenIssuer: string }) {
  const base = cfg.publicUrl.replace(/\/$/, "");
  const iss = cfg.tokenIssuer.replace(/\/$/, "");
  return {
    schemaVersion: "1",
    id: cfg.serviceId,
    name: "Sales assistant",
    version: AGENT_VERSION,
    description: "Chat assistant that sizes storage, compares terms and drafts quotes. Prices come from sales.quote.",
    owner: { team: "Sales AI", contact: "sales-ai@example.com" },
    channel: "prod",
    health: `${base}/health`,
    personas: ["partner", "seller"],
    auth: {
      type: "oauth2-client-credentials",
      issuer: iss,
      tokenEndpoint: `${iss}/oauth/token`,
      scopes: { "agent:chat": "Chat with the sales assistant" },
      allowSandboxClients: false,
    },
    dataClassification: "illustrative",
    deprecated: false,
    interfaces: {
      a2ui: {
        endpoint: `${base}/a2ui`,
        catalogs: [{ id: CATALOG_IDS.salesV2, minVersion: "2.0" }],
        surfaces: [{
          id: "sales.assistant",
          summary: "Chat replies. POST { text } to get a reply surface: one sentence plus an OptionTable of three nearby capacity points with Create quote and Compare terms buttons. agent.createQuote creates a real quote in sales.quote (the caller's token must also list sales.quote in its audience), reports quote.created, and answers in a new surface (so the option table stays in the conversation) with a button wired to the portal action portal.openQuote { quoteId, step: 3 } (the Quote Builder). Built on catalog sales/v2, with the same OptionTable as the quote flow.",
          inputs: { text: "string" },
          outcomes: ["quote.created"],
          scopes: ["agent:chat"],
          examples: EXAMPLE_NAMES.map((n) => `${base}/examples/${n}.json`),
        }],
        actions: AGENT_ACTIONS,
      },
    },
  };
}
