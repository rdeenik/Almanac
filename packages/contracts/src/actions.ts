import type { Scope } from "./personas.js";

/** Named intents. Never URLs. */
export const QUOTE_ACTIONS = {
  "quote.open": "quote:read",
  "quote.setCapacity": "quote:write",
  "quote.setTerm": "quote:write",
  "quote.setWorkload": "quote:write",
  "quote.setOptions": "quote:write",
  "quote.setProduct": "quote:write",
  "quote.setConfig": "quote:write",
  // Moving between steps needs only read: for a caller without quote:write the step isn't saved.
  "quote.nextStep": "quote:read",
  "quote.prevStep": "quote:read",
  "quote.submit": "quote:write",
  /** Since 2.2: confirm the quote is stored (every edit is saved as it is made). */
  "quote.save": "quote:write",
  /** Since 2.2: compute the payment schedule for the billing frequency. */
  "quote.generateSchedule": "quote:write",
  /** Since 2.2: the TCO dialog's competitor (what-if, needs only read; saved on the quote for writers). */
  "quote.setCompetitor": "quote:read",
} as const satisfies Record<string, Scope>;

export const AGENT_ACTIONS = {
  "agent.chat": "agent:chat",
  "agent.selectOption": "agent:chat",
  "agent.compareTerms": "agent:chat",
  "agent.createQuote": "agent:chat",
  /** Since 2.1: move the chat wizard to a step, sending the whole /cfg. */
  "agent.goto": "agent:chat",
} as const satisfies Record<string, Scope>;

export const TCO_ACTIONS = {
  "tco.open": "tco:read",
  "tco.setCompetitor": "tco:read",
} as const satisfies Record<string, Scope>;

export const PROPOSAL_ACTIONS = {
  "proposal.create": "proposal:write",
  "proposal.open": "proposal:read",
} as const satisfies Record<string, Scope>;

export type QuoteAction = keyof typeof QUOTE_ACTIONS;
export type AgentAction = keyof typeof AGENT_ACTIONS;

/** Handled by the portal in the browser, never sent to a service. */
export const PORTAL_ACTIONS = ["portal.openQuote", "portal.openOpportunities", "portal.openOpportunity", "portal.openProposal", "portal.openUrl"] as const;
/** portal.openOpportunity { opportunityId }; portal.openUrl { url } opens an http(s) URL in a new tab (anything else is refused). */
export type PortalOpenUrl = { url: string };
export type PortalOpenQuote = { quoteId: string; step: number };

export const OUTCOMES = ["quote.created", "quote.submitted", "proposal.created"] as const;
export type OutcomeType = (typeof OUTCOMES)[number];
export type Outcome = { type: OutcomeType; quoteId: string; [k: string]: unknown };

/** Action prefix -> service ID. Portals route with this; `portal.*` stays in the browser. */
export const ACTION_PREFIX_TO_SERVICE: Record<string, string> = { quote: "sales.quote", agent: "sales.agent", tco: "sales.tco", proposal: "sales.proposal" };

export function serviceForAction(name: string): string | "portal" | null {
  const prefix = name.split(".")[0];
  if (prefix === "portal") return "portal";
  return ACTION_PREFIX_TO_SERVICE[prefix] ?? null;
}

export const WORKLOADS = [
  { value: "vmware", label: "VMware" },
  { value: "databases", label: "Databases" },
  { value: "file-object", label: "File and object" },
  { value: "ai", label: "AI" },
] as const;
export const CAPACITIES_TB = [100, 200, 350, 500, 750, 1000] as const;
export const TERMS_MONTHS = [12, 36, 60] as const;
