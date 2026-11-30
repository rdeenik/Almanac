import { issueToken, loadSigningKey, generateSigningJwk, verifyToken, JwksCache, type SigningKey } from "@purplestar/auth";
import { createApp } from "../src/app.js";
import { memoryQuoteStore } from "../src/store.js";
import type { TcoClient } from "../src/tco-client.js";

export const ISS = "https://almanac.test";
let key: SigningKey;
export async function setup(opts: { powerSpace?: boolean; now?: () => number; tco?: TcoClient } = {}) {
  JwksCache.clear();
  key ??= await loadSigningKey(JSON.stringify(await generateSigningJwk()));
  const store = memoryQuoteStore();
  const app = createApp({
    store,
    verify: (r, requiredScope) => verifyToken(r, { issuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, audience: "sales.quote", requiredScope, fetcher: async () => new Response(JSON.stringify({ keys: [key.publicJwk] })) }),
    config: { serviceId: "sales.quote", publicUrl: "https://sales-quote.test", tokenIssuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, powerSpace: !!opts.powerSpace },
    now: opts.now,
    tco: opts.tco,
  });
  const tokenFor = async (persona: "partner" | "seller" | "customer", scopes = ["quote:read", "quote:write"], aud = ["sales.quote"]) =>
    (await issueToken(key, ISS, { sub: `app:portal.${persona}`, persona, audiences: aud }, scopes)).token;
  const action = (name: string, context: Record<string, unknown>) => ({ version: "1.0", action: { name, surfaceId: "quote-Q-1042", sourceComponentId: "x", timestamp: new Date().toISOString(), context } });
  const post = (path: string, body: unknown, token?: string, headers: Record<string, string> = {}) =>
    app.request(path, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify(body) });
  return { app, store, tokenFor, action, post, key };
}

/** Every key anywhere in a JSON value. */
export function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); allKeys(x, out); }
  return out;
}
export const text = (v: unknown) => JSON.stringify(v).toLowerCase();
