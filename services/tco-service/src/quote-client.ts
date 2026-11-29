// How the TCO service reads a quote: the QUOTE_SERVICE service binding (tests: in-memory). The caller's token is
// forwarded, so the quote service filters the quote for the caller's persona.
export interface QuoteView {
  id: string; name: string; productId: string; capacityTb: number; termMonths: number; workload: string;
  /** Persona-filtered: netTotal (seller, customer) or partnerTotal (partner). */
  price: Record<string, number>;
}
export interface QuoteReader { get(callerToken: string, quoteId: string): Promise<QuoteView> }

export class UpstreamError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function bindingQuoteReader(binding: Fetcher): QuoteReader {
  return {
    async get(token, quoteId) {
      const res = await binding.fetch(new Request(`https://sales.quote/quotes/${encodeURIComponent(quoteId)}`, { headers: { authorization: `Bearer ${token}` } }));
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new UpstreamError(res.status, String(json.message ?? json.error ?? `quote service ${res.status}`));
      return json as unknown as QuoteView;
    },
  };
}
