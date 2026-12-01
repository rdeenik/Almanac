// Almanac reads services' discovery files (manifest, OpenAPI, examples, agent cards) with its own short-lived token:
// subject almanac:registry, audience the one service whose allowed host is being read, scope service:describe only,
// valid 60 seconds. Services serve their discovery files to that scope alone and refuse it on every other route.
import { issueToken } from "@purplestar/auth";
import { ALMANAC_SUBJECT, DESCRIBE_SCOPE, DESCRIBE_TOKEN_TTL_SECONDS } from "@purplestar/contracts";
import type { Registry, SafeFetch } from "@almanac/core";
import type { Env } from "./env.js";
import { signingKey } from "./keys.js";

const cache = new Map<string, { token: string; exp: number }>();

async function describeToken(env: Env, serviceId: string): Promise<string | null> {
  const iss = env.PLATFORM_URL.replace(/\/$/, "");
  const key = `${iss}|${serviceId}`;
  const now = Math.floor(Date.now() / 1000);
  const hit = cache.get(key);
  if (hit && hit.exp - 15 > now) return hit.token;
  try {
    const { token, claims } = await issueToken(await signingKey(env), iss, { sub: ALMANAC_SUBJECT, persona: "customer", audiences: [serviceId] }, [DESCRIBE_SCOPE], { ttlSeconds: DESCRIBE_TOKEN_TTL_SECONDS });
    cache.set(key, { token, exp: claims.exp });
    return token;
  } catch {
    return null; // no signing key (first deploy): the service answers 401 and the report says so
  }
}

/** Wrap the safe fetch: requests to a registered service's allowed host carry a discovery token for that service. */
export function describingFetch(env: Env, registry: Registry, safe: SafeFetch): SafeFetch {
  let hosts: Promise<Map<string, string>> | null = null;
  return async (url, init = {}) => {
    let host: string;
    try { host = new URL(url).host.toLowerCase(); } catch { return safe(url, init); }
    hosts ??= registry.listServices().then((l) => new Map(l.map((s) => [s.allowed_host.toLowerCase(), s.id])));
    const serviceId = (await hosts).get(host);
    const token = serviceId ? await describeToken(env, serviceId) : null;
    return safe(url, token ? { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } } : init);
  };
}
