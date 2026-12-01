export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  SALES_QUOTE?: Fetcher;
  SALES_AGENT?: Fetcher;
  SALES_TCO?: Fetcher;
  SALES_PROPOSAL?: Fetcher;
  RL_PUBLIC?: RateLimit;
  RL_TOKEN?: RateLimit;
  RL_WRITE?: RateLimit;
  PLATFORM_URL: string;
  ENVIRONMENT: string;
  /** host=BINDING pairs: in-account services reached through service bindings, not workers.dev fetches. */
  SERVICE_BINDINGS?: string;
  /** Private ES256 JWK (secret). */
  ALMANAC_SIGNING_KEY: string;
  /** Optional previous public JWK, still published during key rotation. */
  ALMANAC_SIGNING_KEY_PREVIOUS?: string;
  /** MCP builder sign-in: OAuth grants and tokens (hashed) of @cloudflare/workers-oauth-provider. */
  OAUTH_KV: KVNamespace;
  /** Cloudflare Access in front of /oauth/authorize: team domain and that application's AUD tag (both public values). */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD_MCP?: string;
  /** The Access application in front of the registry's own pages (people in a browser). Public value. */
  ACCESS_AUD_WEB?: string;
  /** Local dev only (ENVIRONMENT=development on localhost): the builder email the sign-in page assumes. */
  DEV_BUILDER_EMAIL?: string;
}
export interface RateLimit { limit(o: { key: string }): Promise<{ success: boolean }> }
