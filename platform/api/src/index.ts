import { Hono } from "hono";
import { Registry, d1Sql, handleTokenRequest, authServerMetadata, oauthError } from "@almanac/core";
import type { Env } from "./env.js";
import { bodyLimit, rateLimit, clientIp, requireCaller, type Vars } from "./middleware.js";
import { signingKey, jwks } from "./keys.js";
import { files } from "./files-routes.js";
import { rest } from "./rest.js";
import { handleMcp } from "./mcp.js";
import { mountAuthorize, providerFor } from "./oauth.js";

type H = { Bindings: Env; Variables: Vars };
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

// ---- MCP builder sign-in (the consent page; /mcp itself is the OAuth provider's protected route) ----
app.use("/oauth/authorize", rateLimit((e) => e.RL_TOKEN, (r) => `authz:${clientIp(r)}`));
mountAuthorize(app);

// ---- everything below needs a caller (principal.ts) and is written to the audit log ----
const publicLimit = rateLimit((e) => e.RL_PUBLIC, (r) => `pub:${clientIp(r)}`);

// REST API
app.use("/api/*", publicLimit, requireCaller("api"));
app.route("/api/v1", rest);
app.all("/api/*", (c) => c.json({ error: "not_found" }, 404));

// Frozen files: catalogs, package tarballs, skills, schemas
for (const p of ["/a2ui/*", "/packages/*", "/skills/*", "/schemas/*"]) app.use(p, publicLimit, requireCaller("download"));
app.route("/", files);

// The registry's own pages (SPA): people signed in through Cloudflare Access
app.all("*", publicLimit, requireCaller("web"), (c) => c.env.ASSETS.fetch(c.req.raw));

/** Grant type of a token request, read from a copy so the body stays intact for whoever handles it. */
async function grantType(req: Request) {
  if (req.method !== "POST") return null;
  try { return new URLSearchParams(await req.clone().text()).get("grant_type"); } catch { return null; }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // A first deploy (env "bootstrap") has no KV yet: serve everything but MCP.
    if (!env.OAUTH_KV) return new URL(req.url).pathname.startsWith("/mcp") ? Response.json({ error: "unavailable", message: "MCP sign-in isn't set up on this deployment." }, { status: 503 }) : app.fetch(req, env, ctx);
    const url = new URL(req.url);
    // One authorization server, one token endpoint: apps use client credentials (Almanac's ES256 tokens); MCP clients
    // use the authorization-code and refresh grants (the provider's tokens).
    if (url.pathname === "/oauth/token" && (await grantType(req)) === "client_credentials") return app.fetch(req, env, ctx);
    // The provider's own endpoints (client registration, code and refresh grants) are rate limited like the token endpoint.
    if ((url.pathname === "/oauth/register" || url.pathname === "/oauth/token") && env.RL_TOKEN && !(await env.RL_TOKEN.limit({ key: `oauth:${clientIp(req)}` })).success) {
      return Response.json({ error: "rate_limited", message: "Too many requests. Slow down and retry shortly." }, { status: 429, headers: { "retry-after": "30" } });
    }
    const provider = providerFor(env, {
      api: async (r, e, c) => {
        const limited = e.RL_PUBLIC ? !(await e.RL_PUBLIC.limit({ key: `mcp:${clientIp(r)}` })).success : false;
        if (limited) return Response.json({ error: "rate_limited" }, { status: 429, headers: { "retry-after": "60" } });
        return handleMcp(r, e, c, c.props);
      },
      app,
    });
    const res = await provider.fetch(req, env, ctx);
    // The metadata names both kinds of client: the provider's (authorization code, refresh) and the apps' (client credentials).
    if (url.pathname === "/.well-known/oauth-authorization-server" && res.ok) {
      const meta = (await res.json()) as Record<string, unknown>;
      const own = authServerMetadata(issuer(env));
      const merge = (a: unknown, b: unknown) => [...new Set([...((a as string[]) ?? []), ...((b as string[]) ?? [])])];
      return Response.json({
        ...meta, jwks_uri: own.jwks_uri, service_documentation: own.service_documentation,
        grant_types_supported: merge(meta.grant_types_supported, own.grant_types_supported),
        token_endpoint_auth_methods_supported: merge(meta.token_endpoint_auth_methods_supported, own.token_endpoint_auth_methods_supported),
        scopes_supported: merge(meta.scopes_supported, own.scopes_supported),
      }, { headers: { "cache-control": "public, max-age=300" } });
    }
    return res;
  },
} satisfies ExportedHandler<Env>;
