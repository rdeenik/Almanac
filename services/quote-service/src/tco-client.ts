// The TCO dialog's parts come from sales.tco over the TCO_SERVICE binding. The caller's token is forwarded, so the TCO
// service checks the caller's own tco:read scope. Optional: without the binding, or when the call fails, the dialog
// says the estimate is unavailable and the quote still works.
import type { A2uiComponent } from "@purplestar/contracts";

export interface TcoElements {
  roots: Partial<Record<"picker" | "chart" | "view" | "note", string>>;
  components: A2uiComponent[];
  dataModel: Record<string, Record<string, unknown>>;
}
export interface TcoElementsRequest {
  prefix: string; quoteId: string; parts: ("picker" | "chart" | "view")[]; actionName: string; locked: boolean;
  theme: string; capacityTb: number; termMonths: number; ownTotal: number; vendor?: string; model?: string;
}
export interface TcoClient { elements(callerToken: string, body: TcoElementsRequest): Promise<TcoElements | null> }

export function bindingTcoClient(binding: Fetcher): TcoClient {
  return {
    async elements(token, body) {
      try {
        const res = await binding.fetch(new Request("https://sales.tco/elements", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
        if (!res.ok) return null;
        return (await res.json()) as TcoElements;
      } catch {
        return null;
      }
    },
  };
}
