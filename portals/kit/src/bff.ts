// The only network calls the browser makes: same-origin /bff/*. No service URLs, tokens or secrets here.
import type { A2uiResponse } from "@everpure/contracts";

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
export interface Opportunity { id: string; name: string; account: string; quoteId: string | null; quotes: { id: string; status: string }[] }

export const bff = {
  session: () => call<Session>("/bff/session"),
  opportunities: () => call<Opportunity[]>("/bff/opportunities"),
  a2ui: (serviceId: string, body: unknown) => call<A2uiResponse>(`/bff/a2ui/${encodeURIComponent(serviceId)}`, { method: "POST", body: JSON.stringify(body) }),
  reset: () => call<{ ok: boolean }>("/bff/reset", { method: "POST", body: "{}" }),
};
