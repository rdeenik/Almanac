// Cloudflare Access for people in a browser (admin pages, the seller portal). Not used for agents, services or MCP.
// Cloudflare Access sits in front of the Worker; this checks its JWT again in code, plus an email allowlist.
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface AccessSettings {
  /** "development" enables the local bypass (with devEmail, on localhost only). */
  environment: string;
  /** e.g. https://<team>.cloudflareaccess.com */
  teamDomain: string | undefined;
  /** The Access application's AUD tag. */
  aud: string | undefined;
  /** Comma-separated email allowlist. */
  allowlist: string | undefined;
  /** Local dev only. Ignored unless environment is "development" AND the request host is localhost. */
  devEmail?: string;
  /** Wording for refusals, for example "Almanac admin" or "seller portal". */
  what?: string;
  /**
   * Also accept the CF_Authorization cookie. Only for read requests on paths Access doesn't sit in front of (a site's
   * own API calls): a cookie rides along on cross-site requests, so never use it to authorize a change.
   */
  cookie?: boolean;
}

/** The Access JWT from the header Access adds, or (when allowed) from the CF_Authorization cookie. */
function accessJwt(req: Request, cookie: boolean | undefined): string | null {
  const h = req.headers.get("cf-access-jwt-assertion");
  if (h) return h;
  if (!cookie) return null;
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === "CF_Authorization" && v.length) return v.join("=");
  }
  return null;
}

export type AccessIdentity = { ok: true; email: string; via: "access" | "dev-bypass" } | { ok: false; status: 403; reason: string; email?: string };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The dev bypass works only under `wrangler dev`: development environment and a localhost request. Never when deployed. */
export function accessDevBypassActive(s: Pick<AccessSettings, "environment" | "devEmail">, url: URL): boolean {
  return s.environment === "development" && !!s.devEmail && LOCAL_HOSTS.has(url.hostname);
}

export const parseAllowlist = (s: string | undefined) => new Set((s ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));

const jwksCache = new Map<string, JWTVerifyGetKey>();

/** Verify the Cf-Access-Jwt-Assertion header (team JWKS, issuer, audience) and the allowlist. Fails closed. */
export async function accessIdentity(req: Request, s: AccessSettings, getKey?: JWTVerifyGetKey): Promise<AccessIdentity> {
  const url = new URL(req.url);
  const what = s.what ?? "this app";
  if (accessDevBypassActive(s, url)) return { ok: true, email: s.devEmail!.trim().toLowerCase(), via: "dev-bypass" };
  const jwt = accessJwt(req, s.cookie);
  if (!jwt) return { ok: false, status: 403, reason: "No Cloudflare Access session. Sign in through Cloudflare Access." };
  if (!s.teamDomain?.startsWith("https://") || !s.aud || s.aud.startsWith("<")) {
    return { ok: false, status: 403, reason: `Access is not configured for ${what} (ACCESS_TEAM_DOMAIN / ACCESS_AUD).` };
  }
  const team = s.teamDomain.replace(/\/$/, "");
  let keys = getKey ?? jwksCache.get(team);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
    jwksCache.set(team, keys);
  }
  try {
    const { payload } = await jwtVerify(jwt, keys, { issuer: team, audience: s.aud });
    const email = String(payload.email ?? "").toLowerCase();
    if (!email) return { ok: false, status: 403, reason: "The Access token has no email." };
    if (!parseAllowlist(s.allowlist).has(email)) return { ok: false, status: 403, reason: `This account is not on the ${what} allowlist.`, email };
    return { ok: true, email, via: "access" };
  } catch {
    return { ok: false, status: 403, reason: "The Cloudflare Access token is invalid or expired." };
  }
}
