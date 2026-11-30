// The portal's only data source: sales.proposal over the PROPOSAL_SERVICE binding, with this portal's OWN client
// credentials (an Almanac app with the customer persona). So only customer prices can ever reach the page.
export interface ProposalData {
  quote: { id: string; name: string; opportunityId: string; account: string | null; opportunityName: string | null; capacityTb: number; termMonths: number; workload: string; workloadLabel: string; product: { title: string; tag: string; rackUnits: number }; status: string };
  customer: { lines: { id: string; kind: string; sku: string; qty?: number; termMonths?: number | null; unitPrice?: number; lineTotal?: number }[]; total: number; facts: { label: string; value: string }[] } | null;
  tco: { competitor: string | null; chart: string | null; figures: { label: string; value: string }[]; rows: { id: string; cells: Record<string, string> }[] } | null;
}
export interface ProposalSource { get(quoteId: string): Promise<ProposalData | null> }

export class SourceError extends Error {}

const REFRESH_MARGIN = 60;
const claimsOf = (jwt: string) => JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as { exp: number; persona?: string };

export interface SourceEnv { ALMANAC?: Fetcher; PROPOSAL_SERVICE: Fetcher; TOKEN_ENDPOINT: string; APP_CLIENT_ID?: string; APP_CLIENT_SECRET?: string }

export function bindingSource(env: SourceEnv): ProposalSource {
  let cache: { token: string; exp: number } | null = null;
  const token = async () => {
    const now = Math.floor(Date.now() / 1000);
    if (cache && cache.exp - REFRESH_MARGIN > now) return cache.token;
    if (!env.APP_CLIENT_ID || !env.APP_CLIENT_SECRET) throw new SourceError("The proposal portal has no client credentials yet.");
    const req = new Request(env.TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + btoa(`${encodeURIComponent(env.APP_CLIENT_ID)}:${encodeURIComponent(env.APP_CLIENT_SECRET)}`) },
      body: "grant_type=client_credentials",
    });
    const res = await (env.ALMANAC ? env.ALMANAC.fetch(req) : fetch(req));
    if (!res.ok) throw new SourceError(`Almanac refused a token (${res.status}).`);
    const t = ((await res.json()) as { access_token: string }).access_token;
    // Defence in depth: this portal must only ever act as the customer.
    if (claimsOf(t).persona !== "customer") throw new SourceError("The proposal portal's client must have the customer persona.");
    cache = { token: t, exp: claimsOf(t).exp };
    return t;
  };
  return {
    async get(quoteId) {
      const res = await env.PROPOSAL_SERVICE.fetch(new Request(`https://sales.proposal/proposals/${encodeURIComponent(quoteId)}/data`, { headers: { authorization: `Bearer ${await token()}` } }));
      if (res.status === 404) return null;
      if (!res.ok) throw new SourceError(`sales.proposal answered ${res.status}.`);
      return (await res.json()) as ProposalData;
    },
  };
}
