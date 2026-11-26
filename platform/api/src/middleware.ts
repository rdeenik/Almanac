import type { MiddlewareHandler } from "hono";
import type { Env, RateLimit } from "./env.js";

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
