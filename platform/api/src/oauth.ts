// Builder sign-in for the MCP server. /mcp is an OAuth 2.1 protected resource: an MCP client that connects without a
// token gets a 401 pointing at Almanac's protected-resource metadata, registers itself, and opens /oauth/authorize in
// the builder's browser. That page sits behind Cloudflare Access (email code); the Access email must belong to an
// active builder. The builder approves the client and the client gets a short-lived access token (plus a refresh
// token). Headless agents can still send their builder key (Authorization: Bearer bld_...) instead.
// Nothing at /mcp is anonymous. The library (@cloudflare/workers-oauth-provider) stores grants in OAUTH_KV, hashed.
// Every token the library issues (code exchange, refresh) re-checks the builder and is written to the audit log.
import { OAuthProvider, OAuthError, AuthorizationError, CimdFetchError, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Hono } from "hono";
import { accessIdentity } from "@purplestar/auth";
import { verifyBuilder } from "@almanac/core";
import type { Env } from "./env.js";
import { depsFor } from "./rest.js";

/** What a grant (or a builder key) carries into the MCP handler as ctx.props. */
export interface BuilderProps { builderId: string; via: "oauth" | "key" }

export const MCP_SCOPE = "almanac:build";
const ACCESS_TTL = 3600; // 1 hour
const REFRESH_TTL = 30 * 86400; // 30 days

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const issuer = (env: Env) => env.PLATFORM_URL.replace(/\/$/, "");
const helpers = (env: Env) => (env as Env & { OAUTH_PROVIDER: OAuthHelpers }).OAUTH_PROVIDER;

/** Active builders' emails: the only people the Access check lets through. */
async function builderAllowlist(env: Env) {
  const builders = await depsFor(env).registry.listBuilders();
  return builders.filter((b) => b.status === "active").map((b) => b.email.toLowerCase());
}

/** The signed-in builder: Cloudflare Access email (or the local dev bypass), matched to an active builder. */
async function signedInBuilder(req: Request, env: Env) {
  const allow = await builderAllowlist(env);
  const id = await accessIdentity(req, {
    environment: env.ENVIRONMENT, teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD_MCP, allowlist: allow.join(","), devEmail: env.DEV_BUILDER_EMAIL, what: "Almanac builder sign-in",
  });
  if (!id.ok) return { ok: false as const, reason: id.reason };
  const b = (await depsFor(env).registry.listBuilders()).find((x) => x.status === "active" && x.email.toLowerCase() === id.email);
  if (!b) return { ok: false as const, reason: "This email isn't an active Almanac builder. Ask an Almanac admin for builder access." };
  return { ok: true as const, builder: b };
}

// Plain, self-contained page. No colors of its own: system colors follow the browser's light or dark scheme.
const page = (title: string, body: string, status = 200, headers?: Headers) => {
  const h = headers ?? new Headers();
  h.set("content-type", "text/html; charset=utf-8");
  h.set("cache-control", "no-store");
  if (!h.has("x-frame-options")) h.set("x-frame-options", "DENY");
  if (!h.has("content-security-policy")) h.set("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;max-width:560px;margin:10vh auto;padding:0 20px}h1{font-size:22px}code{font-size:14px}.note{border-left:3px solid;padding:4px 12px}button{font:inherit;padding:8px 16px;margin-right:8px;cursor:pointer}.muted{opacity:.75;font-size:14px}</style></head>
<body>${body}</body></html>`, { status, headers: h });
};

/** GET and POST /oauth/authorize, on the registry's own Hono app (the provider's defaultHandler). */
export function mountAuthorize<E extends { Bindings: Env }>(app: Hono<E>) {
  const fail = (e: unknown) => {
    if (e instanceof AuthorizationError && e.redirectTo) return Response.redirect(e.redirectTo, 302);
    if (e instanceof AuthorizationError || e instanceof CimdFetchError) {
      const msg = e instanceof AuthorizationError ? e.description : "This app could not be verified.";
      return page("Sign-in failed", `<h1>Sign-in failed</h1><p>${esc(msg)}</p><p class="muted">Start the connection again from your MCP client.</p>`, 400);
    }
    throw e;
  };

  app.get("/oauth/authorize", async (c) => {
    try {
      const oauth = helpers(c.env);
      const request = await oauth.parseAuthRequest(c.req.raw);
      const who = await signedInBuilder(c.req.raw, c.env);
      if (!who.ok) return page("Not allowed", `<h1>You can't connect to Almanac</h1><p>${esc(who.reason)}</p>`, 403);
      const d = await oauth.describeConsent(request);
      const consent = await oauth.beginConsent(request);
      const origin = d.clientDomain ? `Published by <strong>${esc(d.clientDomain)}</strong>.` : "This app registered itself; its name is not verified.";
      return page(`Connect ${d.clientName}`, `
<h1>Connect ${esc(d.clientName)} to Almanac?</h1>
<p>Signed in as <strong>${esc(who.builder.email)}</strong> (builder <code>${esc(who.builder.id)}</code>).</p>
<p>${origin} Access will be sent to <strong>${esc(d.redirectHost)}</strong>.</p>
${d.redirectIsLoopback ? '<p class="note"><strong>This sends access to an app on your computer.</strong> Continue only if you just started connecting from it.</p>' : ""}
<p>It will be able to use every Almanac MCP tool as you: read the registry, scaffold and check apps, and create, register and delete your sandbox apps. Access lasts an hour and renews for up to 30 days while you keep using it. An admin can end it by suspending your builder.</p>
<form method="post">
<input type="hidden" name="handle" value="${esc(consent.handle)}">
<button name="decision" value="approve">Allow</button><button name="decision" value="deny">Deny</button>
</form>`, 200, consent.headers);
    } catch (e) { return fail(e); }
  });

  app.post("/oauth/authorize", async (c) => {
    try {
      const oauth = helpers(c.env);
      const who = await signedInBuilder(c.req.raw, c.env);
      if (!who.ok) return page("Not allowed", `<h1>You can't connect to Almanac</h1><p>${esc(who.reason)}</p>`, 403);
      const form = await c.req.raw.formData();
      const handle = String(form.get("handle") ?? "");
      if (form.get("decision") !== "approve") {
        const denied = await oauth.denyConsent(c.req.raw, handle);
        return new Response(null, { status: 302, headers: denied.headers });
      }
      const approved = await oauth.approveConsent(c.req.raw, handle, { scope: [MCP_SCOPE] });
      const props: BuilderProps = { builderId: who.builder.id, via: "oauth" };
      const { redirectTo } = await oauth.completeAuthorization({
        request: approved.request, userId: who.builder.id, metadata: { email: who.builder.email }, scope: [MCP_SCOPE], props,
      });
      await depsFor(c.env).registry.audit(`builder:${who.builder.id}`, "mcp.authorize", who.builder.id, { client: approved.request.clientId, via: "oauth" });
      approved.headers.set("location", redirectTo);
      return new Response(null, { status: 302, headers: approved.headers });
    } catch (e) { return fail(e); }
  });
}

/** One provider per platform URL (the resource and issuer identifiers depend on it). */
const providers = new Map<string, OAuthProvider<Env>>();
export function providerFor(env: Env, opts: { api: (req: Request, env: Env, ctx: ExecutionContext & { props?: BuilderProps }) => Promise<Response>; app: { fetch: (req: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response> } }) {
  const iss = issuer(env);
  let p = providers.get(iss);
  if (p) return p;
  p = new OAuthProvider<Env>({
    apiRoute: "/mcp",
    apiHandler: { fetch: (req, e, ctx) => opts.api(req, e as Env, ctx as ExecutionContext & { props?: BuilderProps }) },
    defaultHandler: { fetch: (req, e, ctx) => opts.app.fetch(req, e as Env, ctx) },
    authorizeEndpoint: "/oauth/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: [MCP_SCOPE, "offline_access"],
    requiredScopes: [MCP_SCOPE],
    accessTokenTTL: ACCESS_TTL,
    refreshTokenTTL: REFRESH_TTL,
    resourceMetadata: { resource: `${iss}/mcp`, authorization_servers: [iss], resource_name: "Almanac MCP" },
    // Code exchange and refresh: the builder must still be active (a suspended builder's grant is revoked), and every
    // issued token is audited.
    tokenExchangeCallback: async ({ grantType, props, clientId, env: e }) => {
      const p = props as BuilderProps;
      const registry = depsFor(e as Env).registry;
      const b = p?.builderId ? await registry.getBuilder(p.builderId) : null;
      if (!b || b.status !== "active") {
        await registry.audit(`builder:${p?.builderId ?? "unknown"}`, "mcp.token.refused", p?.builderId ?? null, { grant: grantType, client: clientId });
        throw new OAuthError("invalid_grant", { description: "This builder is suspended or no longer exists. Ask an Almanac admin." });
      }
      await registry.audit(`builder:${b.id}`, "mcp.token", b.id, { grant: grantType, client: clientId });
    },
    // The fallback for agents without a browser: a builder key as the bearer token.
    resolveExternalToken: async ({ token, env: e }) => {
      if (!token.startsWith("bld_")) return null;
      const b = await verifyBuilder(depsFor(e as Env).registry, token);
      return b ? { props: { builderId: b.builderId, via: "key" } satisfies BuilderProps, audience: `${iss}/mcp` } : null;
    },
  });
  providers.set(iss, p);
  return p;
}
