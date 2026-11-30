import { verifyToken } from "@purplestar/auth";
import { createApp } from "./app.js";
import { d1QuoteStore } from "./store.js";
import { bindingTcoClient } from "./tco-client.js";

export interface Env {
  QUOTES_DB: D1Database;
  /** Service binding to almanac-registry, used to fetch JWKS in-account (workers.dev to workers.dev fetches can fail). */
  ALMANAC?: Fetcher;
  /** Service binding to sales-tco: the Quote Builder's TCO dialog. Optional. */
  TCO_SERVICE?: Fetcher;
  SERVICE_ID: string;
  PUBLIC_URL: string;
  TOKEN_ISSUER: string;
  JWKS_URL: string;
  FEATURE_POWER_SPACE?: string;
}

let cached: { key: string; app: ReturnType<typeof createApp> } | null = null;

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const key = [env.SERVICE_ID, env.PUBLIC_URL, env.TOKEN_ISSUER, env.JWKS_URL, env.FEATURE_POWER_SPACE].join("|");
    if (cached?.key !== key) {
      const fetcher = env.ALMANAC ? (url: string) => env.ALMANAC!.fetch(url) : undefined;
      cached = {
        key,
        app: createApp({
          store: d1QuoteStore(env.QUOTES_DB),
          tco: env.TCO_SERVICE ? bindingTcoClient(env.TCO_SERVICE) : undefined,
          verify: (r, requiredScope) => verifyToken(r, { issuer: env.TOKEN_ISSUER, jwksUrl: env.JWKS_URL, audience: env.SERVICE_ID, requiredScope, fetcher }),
          config: { serviceId: env.SERVICE_ID, publicUrl: env.PUBLIC_URL, tokenIssuer: env.TOKEN_ISSUER, jwksUrl: env.JWKS_URL, powerSpace: env.FEATURE_POWER_SPACE === "true" },
        }),
      };
    }
    return cached.app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
