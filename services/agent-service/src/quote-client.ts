// How the agent reaches the quote service. Cloudflare: the QUOTE_SERVICE service binding. Tests: in-memory.
export interface QuoteClient {
  pricePreview(callerToken: string, points: { capacityTb: number; termMonths: number }[]): Promise<Record<string, unknown>[]>;
  createQuote(callerToken: string, body: { opportunityId: string; capacityTb: number; termMonths: number; workload: string; [field: string]: unknown }): Promise<{ quote: { id: string; capacityTb: number; termMonths: number }; caller: { sub: string; persona: string } }>;
  /** Persona stats and catalog cards for a configuration that isn't stored (quote-field keys). */
  preview(callerToken: string, fields: Record<string, unknown>): Promise<{ productId: string; product: string; stats: unknown[]; products: unknown[] }>;
}

export class QuoteServiceError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function bindingQuoteClient(binding: Fetcher): QuoteClient {
  // The caller's token is forwarded: it already lists sales.quote in its audience, so the quote service sees the
  // original app and persona. A production build would use token exchange (on-behalf-of) instead of forwarding.
  const call = async (token: string, path: string, body: unknown) => {
    const res = await binding.fetch(new Request(`https://sales.quote${path}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new QuoteServiceError(res.status, String(json.message ?? json.error ?? `quote service ${res.status}`));
    return json;
  };
  return {
    async pricePreview(token, points) { return ((await call(token, "/price-preview", { points })) as { prices: Record<string, unknown>[] }).prices; },
    async createQuote(token, body) { return (await call(token, "/quotes", body)) as never; },
    async preview(token, fields) { return (await call(token, "/preview", fields)) as never; },
  };
}
