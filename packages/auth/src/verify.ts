import { jwtVerify, createLocalJWKSet, decodeProtectedHeader, errors, type JSONWebKeySet } from "jose";
import type { AccessTokenClaims } from "@purplestar/contracts";
import { PERSONAS, DESCRIBE_SCOPE } from "@purplestar/contracts";
import { parseBearer } from "./secrets.js";

export type VerifyResult =
  | { ok: true; claims: AccessTokenClaims }
  | { ok: false; status: 401 | 403; error: string; description: string };

export interface VerifyOptions {
  issuer: string;
  jwksUrl: string;
  /** This service's ID; must appear in `aud`. */
  audience: string;
  requiredScope?: string;
  /** Personas this endpoint serves (default: all). */
  personas?: readonly string[];
  /** How to fetch the JWKS: a service binding's fetch for in-account issuers, global fetch otherwise. */
  fetcher?: (url: string) => Promise<Response>;
  now?: () => number;
}

/** Interface so services can swap the Cloudflare implementation for an in-memory one in tests. */
export interface TokenVerifier {
  verify(request: Request, opts: Partial<VerifyOptions> & { requiredScope?: string }): Promise<VerifyResult>;
}

const REFRESH_MS = 10 * 60 * 1000;
const MIN_REFETCH_MS = 30 * 1000;

type CacheEntry = { jwks: JSONWebKeySet; fetchedAt: number; kids: Set<string> };
const memory = new Map<string, CacheEntry>();

/** JWKS cache: memory first, then the Cache API (when present), then the network. Refresh every 10 min or on an unknown kid. */
export class JwksCache {
  constructor(private fetcher: (url: string) => Promise<Response> = (u) => fetch(u), private now: () => number = Date.now) {}

  async get(url: string, kid: string | undefined): Promise<JSONWebKeySet> {
    const hit = memory.get(url);
    const age = hit ? this.now() - hit.fetchedAt : Infinity;
    const unknownKid = !!kid && !!hit && !hit.kids.has(kid);
    if (hit && age < REFRESH_MS && !(unknownKid && age > MIN_REFETCH_MS)) return hit.jwks;
    if (!hit) {
      const cached = await this.fromCacheApi(url);
      if (cached && (!kid || cached.kids.has(kid)) && this.now() - cached.fetchedAt < REFRESH_MS) {
        memory.set(url, cached);
        return cached.jwks;
      }
    }
    try {
      const res = await this.fetcher(url);
      if (!res.ok) throw new Error(`JWKS fetch ${res.status}`);
      const jwks = (await res.json()) as JSONWebKeySet;
      const entry: CacheEntry = { jwks, fetchedAt: this.now(), kids: new Set(jwks.keys.map((k) => k.kid ?? "")) };
      memory.set(url, entry);
      await this.toCacheApi(url, entry);
      return jwks;
    } catch (e) {
      // Issuer unreachable: keep verifying with the keys we have.
      if (hit) return hit.jwks;
      throw e;
    }
  }

  private async fromCacheApi(url: string): Promise<CacheEntry | null> {
    const c = (globalThis as { caches?: { default?: Cache } }).caches?.default;
    if (!c) return null;
    try {
      const r = await c.match(new Request(url));
      if (!r) return null;
      const body = (await r.json()) as { jwks: JSONWebKeySet; fetchedAt: number };
      return { ...body, kids: new Set(body.jwks.keys.map((k) => k.kid ?? "")) };
    } catch {
      return null;
    }
  }

  private async toCacheApi(url: string, e: CacheEntry) {
    const c = (globalThis as { caches?: { default?: Cache } }).caches?.default;
    if (!c) return;
    try {
      await c.put(new Request(url), new Response(JSON.stringify({ jwks: e.jwks, fetchedAt: e.fetchedAt }), { headers: { "cache-control": "max-age=86400" } }));
    } catch {
      /* Cache API is best-effort */
    }
  }

  /** Tests only. */
  static clear() {
    memory.clear();
  }
}

const fail = (status: 401 | 403, error: string, description: string): VerifyResult => ({ ok: false, status, error, description });

export async function verifyToken(request: Request, opts: VerifyOptions): Promise<VerifyResult> {
  const token = parseBearer(request.headers.get("authorization"));
  if (!token) return fail(401, "invalid_token", "Missing bearer token");
  return verifyJwt(token, opts);
}

export async function verifyJwt(token: string, opts: VerifyOptions): Promise<VerifyResult> {
  let kid: string | undefined;
  try {
    const h = decodeProtectedHeader(token);
    if (h.alg !== "ES256") return fail(401, "invalid_token", "Unsupported algorithm");
    kid = h.kid;
  } catch {
    return fail(401, "invalid_token", "Malformed token");
  }
  let jwks: JSONWebKeySet;
  try {
    jwks = await new JwksCache(opts.fetcher, opts.now).get(opts.jwksUrl, kid);
  } catch {
    return fail(401, "invalid_token", "Signing keys unavailable");
  }
  if (kid && !jwks.keys.some((k) => k.kid === kid)) return fail(401, "invalid_token", "Unknown signing key");
  try {
    const now = opts.now ? Math.floor(opts.now() / 1000) : undefined;
    const { payload } = await jwtVerify(token, createLocalJWKSet(jwks), {
      issuer: opts.issuer,
      audience: opts.audience,
      algorithms: ["ES256"],
      currentDate: now !== undefined ? new Date(now * 1000) : undefined,
      requiredClaims: ["exp", "iat", "sub", "jti"],
    });
    const claims = payload as unknown as AccessTokenClaims;
    claims.aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud as string];
    if (!PERSONAS.includes(claims.persona)) return fail(403, "insufficient_scope", "Unknown persona");
    if (opts.personas && !opts.personas.includes(claims.persona)) return fail(403, "insufficient_scope", "Persona not served");
    // A discovery token (Almanac reading a manifest) opens the discovery files and nothing else.
    const scopes = String(claims.scope ?? "").split(" ");
    if (scopes.includes(DESCRIBE_SCOPE) && opts.requiredScope !== DESCRIBE_SCOPE) return fail(403, "insufficient_scope", "A discovery token can only read discovery files");
    if (opts.requiredScope && !scopes.includes(opts.requiredScope)) {
      return fail(403, "insufficient_scope", `Missing scope ${opts.requiredScope}`);
    }
    return { ok: true, claims };
  } catch (e) {
    if (e instanceof errors.JWTExpired) return fail(401, "invalid_token", "Token expired");
    if (e instanceof errors.JWTClaimValidationFailed) return fail(401, "invalid_token", `Invalid claim ${e.claim}`);
    return fail(401, "invalid_token", "Invalid signature");
  }
}

/** Scopes in a verified token. */
export const scopesOf = (c: AccessTokenClaims) => new Set(String(c.scope ?? "").split(" ").filter(Boolean));

/** RFC 6750 WWW-Authenticate value. */
export const wwwAuthenticate = (r: Extract<VerifyResult, { ok: false }>) =>
  `Bearer error="${r.error}", error_description="${r.description.replace(/"/g, "'")}"`;
