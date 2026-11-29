import { verifyToken } from "@everpure/auth";
import { createApp } from "./app.js";
import { bindingUpstreams, type BindingEnv } from "./clients.js";

export interface Env extends BindingEnv {
  SERVICE_ID: string;
  PUBLIC_URL: string;
  TOKEN_ISSUER: string;
  JWKS_URL: string;
}

let cached: { key: string; app: ReturnType<typeof createApp> } | null = null;
export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const key = [env.SERVICE_ID, env.PUBLIC_URL, env.TOKEN_ISSUER, env.JWKS_URL, env.TOKEN_ENDPOINT, env.SERVICE_CLIENT_ID].join("|");
    if (cached?.key !== key) {
      const fetcher = env.ALMANAC ? (url: string) => env.ALMANAC!.fetch(url) : undefined;
      cached = {
        key,
        app: createApp({
          verify: (r, requiredScope) => verifyToken(r, { issuer: env.TOKEN_ISSUER, jwksUrl: env.JWKS_URL, audience: env.SERVICE_ID, requiredScope, fetcher }),
          upstreams: bindingUpstreams(env),
          config: { serviceId: env.SERVICE_ID, publicUrl: env.PUBLIC_URL, tokenIssuer: env.TOKEN_ISSUER },
        }),
      };
    }
    return cached.app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
