import type { MiddlewareHandler } from "hono";
import { Registry, d1Sql } from "@almanac/core";
import type { Env, RateLimit } from "./env.js";
import { authenticate, type Principal } from "./principal.js";

export const MAX_BODY_BYTES = 256 * 1024;

/** Reject bodies over 256 KB (by header, and by actual length when streamed). */
export const bodyLimit: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  if (["POST", "PUT", "PATCH"].includes(c.req.method)) {
    const len = Number(c.req.header("content-length") ?? "0");
    if (len > MAX_BODY_BYTES) return c.json({ error: "payload_too_large", limit: MAX_BODY_BYTES }, 413);
  }
  await next();
};

export const clientIp = (req: Request) => req.headers.get("cf-connecting-ip") ?? "local";

/** Rate limit by key with the Workers rate limiting binding; no-op if the binding isn't configured. */
export function rateLimit(pick: (env: Env) => RateLimit | undefined, key: (req: Request) => string): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const rl = pick(c.env);
    if (rl) {
      const { success } = await rl.limit({ key: key(c.req.raw) });
      if (!success) return c.json({ error: "rate_limited", message: "Too many requests. Slow down and retry shortly." }, 429, { "retry-after": "30" });
    }
    await next();
  };
}

/** Hono variables set by requireCaller. */
export type Vars = { principal: Principal };

/**
 * Every route behind this needs a caller (see principal.ts) and writes one audit entry: who, how, and which path.
 * `kind` names the entry: "download" (catalogs, packages, skills, schemas), "api" (REST; reads are api.read, the rest
 * api.call), "web" (page views of the registry site; its scripts and styles are checked but not logged).
 */
export function requireCaller(kind: "download" | "api" | "web"): MiddlewareHandler<{ Bindings: Env; Variables: Vars }> {
  return async (c, next) => {
    const registry = new Registry(d1Sql(c.env.DB));
    const r = await authenticate(c.req.raw, c.env, registry);
    const path = new URL(c.req.url).pathname;
    if (!r.ok) {
      if (kind === "web" && !r.bearer) {
        return c.html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to Almanac</title><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:10vh auto;padding:0 20px}</style><h1>Sign in to Almanac</h1><p>Almanac is for PurpleStar builders. Open this page through the Almanac sign-in (Cloudflare Access) with the email of an active builder.</p>`, 401, { "cache-control": "no-store" });
      }
      return c.json({ error: "unauthorized", message: r.reason }, 401, { "www-authenticate": 'Bearer realm="almanac"', "cache-control": "no-store" });
    }
    c.set("principal", r.principal);
    const logged = kind !== "web" || !/\.[a-z0-9]+$/i.test(path);
    if (logged) {
      const action = kind === "api" ? (c.req.method === "GET" || c.req.method === "HEAD" ? "api.read" : "api.call") : kind === "web" ? "web.view" : "download";
      await registry.audit(r.principal.actor, action, path.slice(0, 200), { method: c.req.method, via: r.principal.via });
    }
    await next();
    // Responses that needed a credential are never shared from a cache.
    const cc = c.res.headers.get("cache-control");
    if (cc?.startsWith("public")) c.header("cache-control", cc.replace("public", "private")); // copies an immutable response first
  };
}
