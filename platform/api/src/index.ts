import { Hono } from "hono";
import { Registry, d1Sql, handleTokenRequest, authServerMetadata, oauthError } from "@almanac/core";
import type { Env } from "./env.js";
import { bodyLimit, rateLimit, clientIp } from "./middleware.js";
import { signingKey, jwks } from "./keys.js";
import { files } from "./files-routes.js";
import { rest } from "./rest.js";
import { handleMcp } from "./mcp.js";
import { mountAuthorize, providerFor } from "./oauth.js";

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

// ---- MCP builder sign-in (the consent page; /mcp itself is the OAuth provider's protected route) ----
app.use("/oauth/authorize", rateLimit((e) => e.RL_TOKEN, (r) => `authz:${clientIp(r)}`));
mountAuthorize(app);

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
