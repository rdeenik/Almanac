import { CATALOG_IDS, AGENT_ACTIONS, DEMO_OPPORTUNITIES, completeCfg } from "@purplestar/contracts";
import { HELP, compareReply, createdReply, fieldsStep, opportunityStep, summaryStep, textReply } from "./replies.js";

/**
 * 2.0.0: chat replies on catalog sales/v2 (same OptionTable as the quote flow); Open quote goes to the Quote Builder.
 * 2.1.0: the chat is a guided quote wizard (opportunity, catalog, product, subscription, services, summary, create)
 *        built from the shared quote fields; adds agent.goto. Compare terms gains Quote this.
 */
export const AGENT_VERSION = "2.1.0";
export const EXAMPLE_NAMES = ["chat-help", "chat-wizard-opportunity", "chat-wizard-catalog-partner", "chat-wizard-subscription", "chat-wizard-summary-seller", "chat-wizard-summary-partner", "chat-created", "chat-compare-seller"];

const EX_CFG = completeCfg({ capacity: 350, workload: ["vmware"], term: ["36"], opportunityId: "006-4MT9" }) as { ok: true; cfg: Record<string, unknown> };
const EX_OPP = DEMO_OPPORTUNITIES.find((o) => o.id === "006-4MT9")!;
// Fixed illustrative numbers in each persona's shape; live replies get them from sales.quote.
const EX_TERMS = { seller: [12, 36, 60].map((m) => ({ termMonths: m, netMonthly: 350 * ({ 12: 16, 36: 14, 60: 12.5 } as Record<number, number>)[m] * 0.7, netTotal: 350 * ({ 12: 16, 36: 14, 60: 12.5 } as Record<number, number>)[m] * 0.7 * m, marginPct: 41 })),
  partner: [12, 36, 60].map((m) => ({ termMonths: m, partnerMonthly: 350 * ({ 12: 16, 36: 14, 60: 12.5 } as Record<number, number>)[m] * 0.7, partnerTotal: 350 * ({ 12: 16, 36: 14, 60: 12.5 } as Record<number, number>)[m] * 0.7 * m })) };
const EX_STATS = {
  seller: [{ label: "List Amount", value: "$176,400.00" }, { label: "Net Amount", value: "$123,480.00" }, { label: "Blended Discount", value: "30.00%" }, { label: "Seller Margin", value: "41%" }],
  partner: [{ label: "List Amount", value: "$176,400.00" }, { label: "Partner Amount", value: "$123,480.00" }],
};
const EX_PRODUCTS = [{ id: "purpleblock-stor65", title: "PurpleBlock", tag: "//Stor65", stats: [{ label: "Rack Units", value: "3" }], range: { label: "Usable Capacity", lo: 100, hi: 1075, min: 100, max: 4200 }, priceLabel: "Partner price from / month", price: "$980.00", facets: { skuType: "Products", family: "PurpleBlock", line: "C", generation: "R4" } }];

export function exampleMessages(name: string): { description: string; persona?: string; messages: unknown[] } {
  const cfg = EX_CFG.cfg;
  switch (name) {
    case "chat-wizard-opportunity":
      return { description: "First wizard step for \"Size 350 TB for VMware, 3 years\": the prefill and the opportunity question.", messages: opportunityStep({ ...cfg, opportunityId: undefined }, ["capacity", "workload", "term"]) };
    case "chat-wizard-catalog-partner":
      return { description: "Catalog step as the partner sees it: the shared filters and a list ProductGrid.", persona: "partner", messages: fieldsStep("catalog", cfg, EX_OPP, ["capacity", "workload", "term"], EX_PRODUCTS, true) };
    case "chat-wizard-subscription":
      return { description: "Subscription step: the same fields as the quote flow's Subscription panel, bound to /cfg.", messages: fieldsStep("subscription", cfg, EX_OPP, ["term"], [], false) };
    case "chat-wizard-summary-seller":
    case "chat-wizard-summary-partner": {
      const persona = name.endsWith("seller") ? "seller" : "partner";
      return { description: `Summary step as the ${persona} sees it: stats, configuration recap, compare terms and Create quote.`, persona, messages: summaryStep(cfg, EX_OPP, "PurpleBlock //Stor65", EX_STATS[persona], EX_TERMS[persona]) };
    }
    case "chat-created":
      return { description: "After Create quote: the confirmation with Open quote (portal.openQuote at step 3).", messages: createdReply("Q-1043", EX_OPP, cfg) };
    case "chat-compare-seller":
      return { description: "\"Compare terms for 500 TB\" as the seller sees it, with Quote this.", persona: "seller", messages: compareReply(350, "vmware", EX_TERMS.seller) };
    default:
      return { description: "Help reply.", messages: textReply(HELP) };
  }
}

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
          summary: "A guided quote wizard in the chat. POST { text }: the text only prefills the configuration (capacity, workload, term, connectivity); the first reply asks which opportunity unless the text names one (\"for Contoso\" or 006-4MT9). Each step is a new message built from the same fields as the sales.quote flow (catalog, product, subscription, services), bound to /cfg; every step button sends agent.goto { to, cfg } with the whole /cfg, and \"Use defaults and review\" jumps to the summary. The summary shows the caller's persona stats from sales.quote, a configuration recap and a term comparison; agent.createQuote { cfg } creates the quote in sales.quote (the caller's token must also list sales.quote in its audience), reports quote.created and answers with Open quote (portal.openQuote { quoteId, step: 3 }). \"Compare terms for 500 TB\" returns a term OptionTable with Quote this.",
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
