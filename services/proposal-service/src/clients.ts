// How the proposal service reaches other services. Cloudflare: service bindings. Tests: in-memory.
export interface CustomerQuote {
  id: string; name: string; opportunityId: string; capacityTb: number; termMonths: number; workload: string; status: string;
  product: { title: string; tag: string; rackUnits: number };
  /** Customer view only: list and net. */
  price: { listMonthly?: number; listTotal?: number; netMonthly?: number; netTotal?: number };
  subscriptionLevel?: string; billingFrequency?: string; competitorVendor?: string; competitorModel?: string;
  /** The customer's own view from sales.quote (customer persona only): line items, total and facts. */
  customer?: { lines: { id: string; kind: string; sku: string; qty?: number; termMonths?: number | null; unitPrice?: number; lineTotal?: number }[]; total: number; facts: { label: string; value: string }[] };
}
/** The TCO parts as sales.tco's POST /elements returns them. */
export interface TcoParts { roots: Record<string, string>; components: unknown[]; dataModel: Record<string, Record<string, unknown>> }
export interface Upstreams {
  /** Read the quote with the caller's token: proves the caller may see it. */
  checkAccess(callerToken: string, quoteId: string): Promise<void>;
  /** Read the quote with the service's own customer-persona token. */
  customerQuote(quoteId: string): Promise<CustomerQuote>;
  /** The TCO surface as a customer sees it (no competitor picker). */
  customerTco(quoteId: string): Promise<{ messages: unknown[] }>;
  /** The TCO chart and table for the page, costed on the customer's total, with the service's own token. */
  customerTcoParts(q: CustomerQuote): Promise<TcoParts>;
  /** Record the proposal URL on the quote with the CALLER's token (needs the caller's quote:write). */
  setProposalUrl(callerToken: string, quoteId: string, url: string): Promise<void>;
}

export class UpstreamError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const REFRESH_MARGIN = 60;
const decode = (jwt: string) => JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { exp: number; persona?: string };

export interface BindingEnv {
  ALMANAC?: Fetcher; QUOTE_SERVICE: Fetcher; TCO_SERVICE: Fetcher;
  TOKEN_ENDPOINT: string; SERVICE_CLIENT_ID?: string; SERVICE_CLIENT_SECRET?: string;
}

export function bindingUpstreams(env: BindingEnv): Upstreams {
  let cache: { token: string; exp: number } | null = null;
  const own = async () => {
    const now = Math.floor(Date.now() / 1000);
    if (cache && cache.exp - REFRESH_MARGIN > now) return cache.token;
    if (!env.SERVICE_CLIENT_ID || !env.SERVICE_CLIENT_SECRET) throw new UpstreamError(503, "The proposal service has no client credentials yet (SERVICE_CLIENT_ID, SERVICE_CLIENT_SECRET).");
    const req = new Request(env.TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + btoa(`${encodeURIComponent(env.SERVICE_CLIENT_ID)}:${encodeURIComponent(env.SERVICE_CLIENT_SECRET)}`) },
      body: "grant_type=client_credentials",
    });
    const res = await (env.ALMANAC ? env.ALMANAC.fetch(req) : fetch(req));
    if (!res.ok) throw new UpstreamError(502, `Almanac refused the proposal service a token (${res.status})`);
    const token = ((await res.json()) as { access_token: string }).access_token;
    // Defence in depth: the page must only ever show what a customer may see.
    if (decode(token).persona !== "customer") throw new UpstreamError(502, "The proposal service's client must have the customer persona");
    cache = { token, exp: decode(token).exp };
    return token;
  };
  const call = async (binding: Fetcher, host: string, path: string, token: string, body?: unknown) => {
    const res = await binding.fetch(new Request(`https://${host}${path}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }));
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new UpstreamError(res.status, String(json.message ?? json.error ?? `${host} ${res.status}`));
    return json;
  };
  const action = (name: string, context: Record<string, unknown>) => ({ version: "1.0", action: { name, surfaceId: `tco-${context.quoteId}`, sourceComponentId: "proposal", timestamp: new Date().toISOString(), context } });
  return {
    async checkAccess(token, id) { await call(env.QUOTE_SERVICE, "sales.quote", `/quotes/${encodeURIComponent(id)}`, token); },
    async customerQuote(id) { return (await call(env.QUOTE_SERVICE, "sales.quote", `/quotes/${encodeURIComponent(id)}`, await own())) as unknown as CustomerQuote; },
    async customerTco(id) { return (await call(env.TCO_SERVICE, "sales.tco", "/a2ui", await own(), action("tco.open", { quoteId: id }))) as { messages: unknown[] }; },
    async customerTcoParts(q) { return (await call(env.TCO_SERVICE, "sales.tco", "/elements", await own(), tcoBody(q))) as unknown as TcoParts; },
    async setProposalUrl(token, id, url) { await call(env.QUOTE_SERVICE, "sales.quote", `/quotes/${encodeURIComponent(id)}/proposal`, token, { url }); },
  };
}

/** What the page asks sales.tco for: chart and table, proposal theme, costed on the customer total. */
export const tcoBody = (q: CustomerQuote) => ({
  prefix: "tco", quoteId: q.id, parts: ["chart", "view"], actionName: "proposal.open", locked: true, theme: "proposal",
  capacityTb: q.capacityTb, termMonths: q.termMonths, ownTotal: q.customer?.total ?? q.price.netTotal ?? 0,
  ...(q.competitorVendor ? { vendor: q.competitorVendor, model: q.competitorModel } : {}),
});
