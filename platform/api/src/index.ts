import { Hono } from "hono";
import { Registry, d1Sql, handleTokenRequest, authServerMetadata, oauthError } from "@almanac/core";
import type { Env } from "./env.js";
import { bodyLimit, rateLimit, clientIp } from "./middleware.js";
import { signingKey, jwks } from "./keys.js";
import { files } from "./files-routes.js";
import { rest } from "./rest.js";
import { handleMcp } from "./mcp.js";

type H = { Bindings: Env };
const app = new Hono<H>();
const issuer = (env: Env) => env.PLATFORM_URL.replace(/\/$/, "");
export const registryFor = (env: Env) => new Registry(d1Sql(env.DB));

app.use("*", bodyLimit);
app.onError((err, c) => {
  console.error("unhandled", err instanceof Error ? err.message : "error");
  return c.json({ error: "internal_error" }, 500);
});

app.get("/health", (c) => c.json({ ok: true, worker: "almanac-registry" }));

// ---- OAuth 2.0 token issuer ----
app.post("/oauth/token", rateLimit((e) => e.RL_TOKEN, (r) => `token:${clientIp(r)}`), async (c) => {
  try {
    return await handleTokenRequest(c.req.raw, { registry: registryFor(c.env), key: await signingKey(c.env), issuer: issuer(c.env) });
  } catch (e) {
    console.error("token endpoint error", e instanceof Error ? e.message : "error");
    return oauthError(500, "server_error", "Token issuance failed");
  }
});
app.get("/.well-known/jwks.json", async (c) => c.json(await jwks(c.env), 200, { "cache-control": "public, max-age=300" }));
app.get("/.well-known/oauth-authorization-server", (c) => c.json(authServerMetadata(issuer(c.env))));

// ---- MCP ----
app.all("/mcp", rateLimit((e) => e.RL_PUBLIC, (r) => `mcp:${clientIp(r)}`), (c) => handleMcp(c.req.raw, c.env, c.executionCtx as unknown as ExecutionContext));

// ---- REST API and frozen files ----
app.use("/api/*", rateLimit((e) => e.RL_PUBLIC, (r) => `pub:${clientIp(r)}`));
app.route("/api/v1", rest);
app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));
// Skills were renamed with the PurpleStar brand: old links (already installed elsewhere) keep working.
const RENAMED_SKILLS: Record<string, string> = { "build-with-everpure-services": "build-with-purplestar-services", "publish-an-everpure-service": "publish-a-purplestar-service" };
app.get("/skills/:old{build-with-everpure-services|publish-an-everpure-service}/*", (c) => {
  const u = new URL(c.req.url);
  u.pathname = u.pathname.replace(`/skills/${c.req.param("old")}/`, `/skills/${RENAMED_SKILLS[c.req.param("old")]}/`);
  return c.redirect(u.toString(), 301);
});
app.route("/", files);

// ---- static site (SPA) ----
app.all("*", rateLimit((e) => e.RL_PUBLIC, (r) => `pub:${clientIp(r)}`), (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
