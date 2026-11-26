import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface AccessEnv {
  ENVIRONMENT: string;
  /** e.g. https://<team>.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN: string;
  /** The Access application's AUD tag. */
  ACCESS_AUD: string;
  /** Secret: comma-separated allowlist. */
  ADMIN_EMAILS: string;
  /** Local dev only. Ignored unless ENVIRONMENT is "development" AND the request host is localhost. */
  DEV_ADMIN_EMAIL?: string;
}

export type AdminIdentity = { ok: true; email: string; via: "access" | "dev-bypass" } | { ok: false; status: 403; reason: string; email?: string };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The dev bypass works only under `wrangler dev`: development environment and a localhost request. Never when deployed. */
export function devBypassActive(env: Pick<AccessEnv, "ENVIRONMENT" | "DEV_ADMIN_EMAIL">, url: URL): boolean {
  return env.ENVIRONMENT === "development" && !!env.DEV_ADMIN_EMAIL && LOCAL_HOSTS.has(url.hostname);
}

export const parseAllowlist = (s: string | undefined) => new Set((s ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));

const jwksCache = new Map<string, JWTVerifyGetKey>();

export async function adminIdentity(req: Request, env: AccessEnv, getKey?: JWTVerifyGetKey): Promise<AdminIdentity> {
  const url = new URL(req.url);
  const allow = parseAllowlist(env.ADMIN_EMAILS);
  if (devBypassActive(env, url)) {
    const email = env.DEV_ADMIN_EMAIL!.trim().toLowerCase();
    return { ok: true, email, via: "dev-bypass" };
  }
  const jwt = req.headers.get("cf-access-jwt-assertion");
  if (!jwt) return { ok: false, status: 403, reason: "No Cloudflare Access session. Sign in through Cloudflare Access." };
  if (!env.ACCESS_TEAM_DOMAIN?.startsWith("https://") || !env.ACCESS_AUD || env.ACCESS_AUD.startsWith("<")) {
    return { ok: false, status: 403, reason: "Access is not configured for this admin (ACCESS_TEAM_DOMAIN / ACCESS_AUD)." };
  }
  const team = env.ACCESS_TEAM_DOMAIN.replace(/\/$/, "");
  let keys = getKey ?? jwksCache.get(team);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
    jwksCache.set(team, keys);
  }
  try {
    const { payload } = await jwtVerify(jwt, keys, { issuer: team, audience: env.ACCESS_AUD });
    const email = String(payload.email ?? "").toLowerCase();
    if (!email) return { ok: false, status: 403, reason: "The Access token has no email." };
    if (!allow.has(email)) return { ok: false, status: 403, reason: "This account is not on the Almanac admin allowlist.", email };
    return { ok: true, email, via: "access" };
  } catch {
    return { ok: false, status: 403, reason: "The Cloudflare Access token is invalid or expired." };
  }
}
