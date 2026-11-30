import { loadSigningKey, type SigningKey } from "@purplestar/auth";
import type { JWK } from "jose";
import type { Env } from "./env.js";

let cached: { raw: string; key: SigningKey } | null = null;
export async function signingKey(env: Env): Promise<SigningKey> {
  if (!env.ALMANAC_SIGNING_KEY) throw new Error("ALMANAC_SIGNING_KEY is not set");
  if (cached?.raw !== env.ALMANAC_SIGNING_KEY) cached = { raw: env.ALMANAC_SIGNING_KEY, key: await loadSigningKey(env.ALMANAC_SIGNING_KEY) };
  return cached.key;
}

export async function jwks(env: Env): Promise<{ keys: JWK[] }> {
  const keys: JWK[] = [(await signingKey(env)).publicJwk];
  if (env.ALMANAC_SIGNING_KEY_PREVIOUS) {
    const { d: _d, ...prev } = JSON.parse(env.ALMANAC_SIGNING_KEY_PREVIOUS) as JWK;
    keys.push(prev);
  }
  return { keys };
}

/** Verify a token Almanac itself issued (signature, issuer, expiry). Used where Almanac is not in `aud`. */
export async function verifyOwnToken(env: Env, token: string): Promise<{ sub: string } | null> {
  const { jwtVerify, createLocalJWKSet } = await import("jose");
  try {
    const { payload } = await jwtVerify(token, createLocalJWKSet(await jwks(env)), { issuer: env.PLATFORM_URL.replace(/\/$/, ""), algorithms: ["ES256"] });
    return typeof payload.sub === "string" ? { sub: payload.sub } : null;
  } catch { return null; }
}
