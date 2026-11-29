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
}
export interface RateLimit { limit(o: { key: string }): Promise<{ success: boolean }> }
