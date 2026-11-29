import { CATALOG_IDS, AGENT_ACTIONS } from "@everpure/contracts";

/** 1.1.0: compact chat columns; Create quote answers in a new message. */
export const AGENT_VERSION = "1.1.0";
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
        catalogs: [{ id: CATALOG_IDS.core, minVersion: "1.0" }, { id: CATALOG_IDS.sales, minVersion: "1.0" }],
        surfaces: [{
          id: "sales.assistant",
          summary: "Chat replies. POST { text } to get a reply surface: one sentence plus an OptionTable of three nearby capacity points with Create quote and Compare terms buttons. agent.createQuote creates a real quote in sales.quote (the caller's token must also list sales.quote in its audience), reports quote.created, and answers in a new surface (so the option table stays in the conversation) with a button wired to the portal action portal.openQuote { quoteId, step: 2 }.",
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
