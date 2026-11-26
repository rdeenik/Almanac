import { z } from "zod";

/** Opportunity ID, for example `006-8KX2`. */
export const OpportunityId = z.string().regex(/^006-[A-Z0-9]{4}$/, "opportunityId looks like 006-8KX2");
/** Quote ID, for example `Q-1042`. */
export const QuoteId = z.string().regex(/^Q-\d{4,6}$/, "quoteId looks like Q-1042");
/** Service IDs are `{domain}.{service}`. */
export const ServiceId = z.string().regex(/^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$/, "service ID looks like sales.quote");
/** App IDs are `portal.<name>` or `sandbox.<name>`. */
export const AppId = z.string().regex(/^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$/, "app ID looks like portal.partner");

export const SERVICE_IDS = { quote: "sales.quote", agent: "sales.agent" } as const;
export const APP_IDS = { partner: "portal.partner", seller: "portal.seller", customer: "portal.customer" } as const;

export const DEMO_QUOTE_ID = "Q-1042";
export const DEMO_OPPORTUNITIES = [
  { id: "006-8KX2", name: "Northwind Health: VMware refresh", account: "Northwind Health", quoteId: "Q-1042" },
  { id: "006-3PL7", name: "Contoso Retail: analytics tier", account: "Contoso Retail", quoteId: null },
  { id: "006-9TQ4", name: "Fabrikam Labs: AI training data", account: "Fabrikam Labs", quoteId: null },
] as const;
