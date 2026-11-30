import { verifyToken } from "@purplestar/auth";
import { createApp } from "./app.js";
import { bindingQuoteClient } from "./quote-client.js";
import { llmIntent } from "./llm.js";

export interface Env {
  ALMANAC?: Fetcher;
  QUOTE_SERVICE: Fetcher;
  SERVICE_ID: string;
  PUBLIC_URL: string;
  TOKEN_ISSUER: string;
  JWKS_URL: string;
  /** "scripted" (default) or "llm". */
  AGENT_MODE?: string;
  AGENT_MODEL?: string;
  ANTHROPIC_API_KEY?: string;
}

let cached: { key: string; app: ReturnType<typeof createApp> } | null = null;
export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const key = [env.SERVICE_ID, env.PUBLIC_URL, env.TOKEN_ISSUER, env.JWKS_URL, env.AGENT_MODE, env.AGENT_MODEL, !!env.ANTHROPIC_API_KEY].join("|");
    if (cached?.key !== key) {
      const fetcher = env.ALMANAC ? (url: string) => env.ALMANAC!.fetch(url) : undefined;
      const useLlm = env.AGENT_MODE === "llm" && !!env.ANTHROPIC_API_KEY;
      cached = {
        key,
        app: createApp({
          verify: (r, requiredScope) => verifyToken(r, { issuer: env.TOKEN_ISSUER, jwksUrl: env.JWKS_URL, audience: env.SERVICE_ID, requiredScope, fetcher }),
          quotes: bindingQuoteClient(env.QUOTE_SERVICE),
          config: { serviceId: env.SERVICE_ID, publicUrl: env.PUBLIC_URL, tokenIssuer: env.TOKEN_ISSUER },
          llm: useLlm ? (text) => llmIntent(text, env.ANTHROPIC_API_KEY!, env.AGENT_MODEL || undefined) : undefined,
        }),
      };
    }
    return cached.app.fetch(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
