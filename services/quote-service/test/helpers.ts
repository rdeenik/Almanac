import { issueToken, loadSigningKey, generateSigningJwk, verifyToken, JwksCache, type SigningKey } from "@purplestar/auth";
import { ALMANAC_SUBJECT, DESCRIBE_SCOPE } from "@purplestar/contracts";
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
  return { app, store, tokenFor, action, post, key, describeToken: (aud = "sales.quote") => describeToken(aud), describeGet: (path: string, aud = "sales.quote") => describeGet(app, path, aud) };
}

/** Almanac's discovery token for one service (what the registry sends when it reads a manifest or an example). */
export async function describeToken(aud: string) {
  key ??= await loadSigningKey(JSON.stringify(await generateSigningJwk()));
  return (await issueToken(key, ISS, { sub: ALMANAC_SUBJECT, persona: "customer", audiences: [aud] }, [DESCRIBE_SCOPE], { ttlSeconds: 60 })).token;
}
/** GET a discovery file the way Almanac does. */
export async function describeGet(app: { request: (p: string, i?: RequestInit) => Response | Promise<Response> }, path: string, aud: string) {
  return app.request(path, { headers: { authorization: `Bearer ${await describeToken(aud)}` } });
}

/** Every key anywhere in a JSON value. */
export function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); allKeys(x, out); }
  return out;
}
export const text = (v: unknown) => JSON.stringify(v).toLowerCase();
