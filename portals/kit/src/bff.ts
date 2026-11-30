// The only network calls the browser makes: same-origin /bff/*. No service URLs, tokens or secrets here.
import type { A2uiResponse } from "@purplestar/contracts";

export class BffCallError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) }, credentials: "same-origin" });
  const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new BffCallError(res.status, body.error ?? "error", body.message ?? "Something went wrong.");
  return body as T;
}

export interface Session { appId: string; persona: string; scopes: string[]; audiences: string[]; expiresAt: number }
/** A quote as lists show it. Status and total come from the quote service, persona-filtered. */
export interface QuoteItem { quoteId: string; opportunityId: string; name: string; status: string; total: number; updatedAt: string; proposalUrl: string | null; account?: string }
export interface Opportunity { id: string; name: string; account: string; stage: string; quotes: QuoteItem[] }

export const bff = {
  session: () => call<Session>("/bff/session"),
  opportunities: () => call<Opportunity[]>("/bff/opportunities"),
  quotes: () => call<QuoteItem[]>("/bff/quotes"),
  createQuote: (opportunityId: string) => call<{ quote: { id: string } }>("/bff/quotes", { method: "POST", body: JSON.stringify({ opportunityId }) }),
  a2ui: (serviceId: string, body: unknown) => call<A2uiResponse>(`/bff/a2ui/${encodeURIComponent(serviceId)}`, { method: "POST", body: JSON.stringify(body) }),
  reset: () => call<{ ok: boolean }>("/bff/reset", { method: "POST", body: "{}" }),
};
