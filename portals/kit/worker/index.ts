// Backend for frontend. Holds the app's client credentials, gets and caches Almanac tokens,
// and forwards A2UI requests to services over service bindings. The browser only calls /bff/* on this origin.
import { Hono, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { accessIdentity } from "@purplestar/auth";
import { A2uiRequest, serviceForAction, DEMO_OPPORTUNITIES, TOKEN_REFRESH_MARGIN_SECONDS } from "@purplestar/contracts";

export interface PortalEnv {
  ASSETS: Fetcher;
  ALMANAC?: Fetcher;
  [binding: string]: unknown;
  APP_ID: string;
  APP_CLIENT_ID: string;
  APP_CLIENT_SECRET: string;
  TOKEN_ENDPOINT: string;
  ENVIRONMENT?: string;
  /** "true" on portals whose BFF holds credentials that only signed-in people may use (the seller portal). */
  ACCESS_REQUIRED?: string;
  /** Cloudflare Access settings (secrets), used when ACCESS_REQUIRED is "true". */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ALLOWED_EMAILS?: string;
  /** Local dev only: ignored unless ENVIRONMENT is "development" and the request host is localhost. */
  DEV_ACCESS_EMAIL?: string;
}

/** Bigger bodies get 413 before anything parses them (zod 3 advisory GHSA-mrhx-c7xc-m3w5, see docs/SECURITY.md). */
export const MAX_BFF_BODY_BYTES = 64 * 1024;

/**
 * Cross-site write protection for /bff/* POSTs. The BFF acts with the app's credentials, so a page on another site
 * must not be able to drive it (a text/plain form post needs no CORS preflight). Requires a JSON body, refuses
 * Sec-Fetch-Site: cross-site, and refuses an Origin other than the portal's own.
 */
export function bffWriteGuard(req: Request): string | null {
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return "Send JSON (content-type: application/json).";
  if (req.headers.get("sec-fetch-site") === "cross-site") return "Cross-site requests are refused.";
  const origin = req.headers.get("origin");
  if (origin !== null && origin !== new URL(req.url).origin) return "Requests from another origin are refused.";
  return null;
}

/** Service ID -> service binding name. In-account services are reached by binding, never by workers.dev URL. */
export const SERVICE_BINDINGS: Record<string, string> = { "sales.quote": "SALES_QUOTE", "sales.agent": "SALES_AGENT", "sales.tco": "SALES_TCO", "sales.proposal": "SALES_PROPOSAL" };

type Cached = { token: string; exp: number; claims: Record<string, unknown> };
let cache: Cached | null = null;
let inflight: Promise<Cached> | null = null;

const decodeClaims = (jwt: string) => JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));

async function fetchToken(env: PortalEnv): Promise<Cached> {
  if (!env.APP_CLIENT_ID || !env.APP_CLIENT_SECRET) throw new BffError(503, "not_configured", "This portal has no client credentials yet. Set APP_CLIENT_ID and APP_CLIENT_SECRET as Worker secrets.");
  const req = new Request(env.TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + btoa(`${encodeURIComponent(env.APP_CLIENT_ID)}:${encodeURIComponent(env.APP_CLIENT_SECRET)}`) },
    body: "grant_type=client_credentials",
  });
  const res = await (env.ALMANAC ? env.ALMANAC.fetch(req) : fetch(req));
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new BffError(502, "token_failed", `Almanac refused a token (${res.status} ${body.error ?? ""}). Check the client credentials.`);
  }
  const { access_token } = (await res.json()) as { access_token: string };
  const claims = decodeClaims(access_token);
  return { token: access_token, exp: Number(claims.exp), claims };
}

/** Cached until shortly before expiry, so an Almanac outage only blocks new tokens. */
export async function getToken(env: PortalEnv, force = false): Promise<Cached> {
  const now = Math.floor(Date.now() / 1000);
  if (!force && cache && cache.exp - TOKEN_REFRESH_MARGIN_SECONDS > now) return cache;
  inflight ??= fetchToken(env).then((t) => (cache = t)).finally(() => (inflight = null));
  try {
    return await inflight;
  } catch (e) {
    // Almanac unreachable: keep using a still-valid token.
    if (cache && cache.exp > now + 5) return cache;
    throw e;
  }
}

export class BffError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 502 | 503, readonly code: string, message: string) { super(message); }
}

const READABLE: Record<number, string> = {
  401: "The service didn't accept this app's credentials.",
  403: "This app isn't allowed to do that. An Almanac admin can grant the scope.",
  404: "Not found.",
  409: "That change isn't possible right now.",
  429: "Too many requests. Try again in a moment.",
};

async function callService(env: PortalEnv, serviceId: string, path: string, init: { method: string; body?: string }) {
  const bindingName = SERVICE_BINDINGS[serviceId];
  const binding = bindingName ? (env[bindingName] as Fetcher | undefined) : undefined;
  if (!binding) throw new BffError(404, "unknown_service", `This portal doesn't call ${serviceId}.`);
  const send = async (force: boolean) => {
    const { token } = await getToken(env, force);
    // Only these headers go to the service. Nothing the browser sends (cookies, persona headers) is forwarded.
    return binding.fetch(new Request(`https://${serviceId}${path}`, { method: init.method, body: init.body, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json" } }));
  };
  let res = await send(false);
  if (res.status === 401) res = await send(true);
  return res;
}

async function relay(res: Response) {
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.ok) return Response.json(body, { status: res.status });
  return Response.json({ error: body?.error ?? "service_error", message: (body?.message as string) ?? READABLE[res.status] ?? "The service had a problem. Try again." }, { status: res.status >= 500 ? 502 : res.status });
}

const SECURITY_HEADERS: Record<string, string> = {
  "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

export function createPortalWorker() {
  const app = new Hono<{ Bindings: PortalEnv }>();
  app.onError((err, c) => {
    if (err instanceof BffError) return c.json({ error: err.code, message: err.message }, err.status);
    console.error("bff error", err instanceof Error ? err.message : "error");
    return c.json({ error: "bff_error", message: "Something went wrong in the portal backend." }, 502);
  });
  app.use("/bff/*", async (c, next) => { await next(); c.header("cache-control", "no-store"); });
  // People only: on the seller portal, every /bff/* call needs a Cloudflare Access login on the allowlist,
  // checked again in code (Access at the edge protects the pages). Agents and services never call /bff/*.
  app.use("/bff/*", async (c, next) => {
    if (c.env.ACCESS_REQUIRED !== "true") return next();
    const who = await accessIdentity(c.req.raw, {
      environment: c.env.ENVIRONMENT ?? "production", teamDomain: c.env.ACCESS_TEAM_DOMAIN, aud: c.env.ACCESS_AUD,
      allowlist: c.env.ALLOWED_EMAILS, devEmail: c.env.DEV_ACCESS_EMAIL, what: "this portal",
    });
    if (!who.ok) return c.json({ error: "access_required", message: who.reason }, 403);
    return next();
  });
  const writes: MiddlewareHandler = async (c, next) => {
    if (c.req.method !== "POST") return next();
    const refused = bffWriteGuard(c.req.raw);
    if (refused) return c.json({ error: "forbidden", message: refused }, 403);
    return next();
  };
  app.use("/bff/*", writes);
  app.use("/bff/*", bodyLimit({ maxSize: MAX_BFF_BODY_BYTES, onError: (c) => c.json({ error: "payload_too_large", message: "Request too large." }, 413) }));

  app.get("/bff/session", async (c) => {
    const { claims } = await getToken(c.env);
    // Identity as the token states it. The browser never configures its persona.
    return c.json({ appId: String(claims.sub).replace(/^app:/, ""), persona: claims.persona, scopes: String(claims.scope).split(" "), audiences: claims.aud, expiresAt: claims.exp });
  });
  // Demo opportunities (illustrative CRM data) with the quotes the quote service holds for each. Statuses and amounts
  // come from the quote service, persona-filtered there; the portal never computes them.
  type QuoteRow = { id: string; opportunityId: string; status: string; total: number; updatedAt: string; name: string; proposalUrl?: string | null };
  const toItem = (q: QuoteRow) => ({ quoteId: q.id, opportunityId: q.opportunityId, name: q.name, status: q.status, total: q.total, updatedAt: q.updatedAt, proposalUrl: q.proposalUrl ?? null });
  const allQuotes = async (env: PortalEnv): Promise<QuoteRow[] | null> => {
    try {
      const res = await callService(env, "sales.quote", "/quotes", { method: "GET" });
      return res.ok ? ((await res.json()) as { quotes: QuoteRow[] }).quotes : null;
    } catch {
      return null; // quote service unreachable
    }
  };
  app.get("/bff/opportunities", async (c) => {
    const quotes = await allQuotes(c.env);
    return c.json(DEMO_OPPORTUNITIES.map((o) => ({
      id: o.id, name: o.name, account: o.account, stage: o.stage,
      quotes: quotes ? quotes.filter((q) => q.opportunityId === o.id).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })).map(toItem)
        : o.quoteId ? [{ quoteId: o.quoteId, opportunityId: o.id, name: "", status: "draft", total: 0, updatedAt: "", proposalUrl: null }] : [],
    })));
  });
  app.get("/bff/quotes", async (c) => {
    const quotes = await allQuotes(c.env);
    if (!quotes) throw new BffError(502, "quote_service", "The quote service is unavailable.");
    return c.json(quotes.map((q) => ({ ...toItem(q), account: DEMO_OPPORTUNITIES.find((o) => o.id === q.opportunityId)?.account ?? q.opportunityId })));
  });
  // "New quote" on an opportunity: an empty draft that opens on the Catalog step.
  app.post("/bff/quotes", async (c) => {
    let body: { opportunityId?: unknown };
    try { body = (await c.req.json()) as { opportunityId?: unknown }; } catch { throw new BffError(400, "invalid_request", "Not valid JSON."); }
    const opportunityId = String(body.opportunityId ?? "");
    if (!DEMO_OPPORTUNITIES.some((o) => o.id === opportunityId)) throw new BffError(404, "not_found", "Unknown opportunity.");
    return relay(await callService(c.env, "sales.quote", "/quotes", { method: "POST", body: JSON.stringify({ opportunityId }) }));
  });

  app.post("/bff/a2ui/:serviceId", async (c) => {
    const serviceId = c.req.param("serviceId");
    const raw = await c.req.text();
    let json: unknown;
    try { json = JSON.parse(raw || "null"); } catch { throw new BffError(400, "invalid_request", "Not valid JSON."); }
    const parsed = A2uiRequest.safeParse(json);
    if (!parsed.success) throw new BffError(400, "invalid_request", "Not a valid A2UI request.");
    if ("action" in parsed.data) {
      const target = serviceForAction(parsed.data.action.name);
      if (target === "portal") throw new BffError(400, "portal_action", "portal.* actions are handled in the browser.");
      if (target !== serviceId) throw new BffError(400, "wrong_service", `Action ${parsed.data.action.name} doesn't belong to ${serviceId}.`);
    } else if (serviceId !== "sales.agent") {
      throw new BffError(400, "unsupported", "Chat text goes to sales.agent.");
    }
    return relay(await callService(c.env, serviceId, "/a2ui", { method: "POST", body: JSON.stringify(parsed.data) }));
  });

  app.post("/bff/reset", async (c) => relay(await callService(c.env, "sales.quote", "/reset", { method: "POST", body: "{}" })));
  app.all("/bff/*", (c) => c.json({ error: "not_found" }, 404));

  app.all("*", async (c) => {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) out.headers.set(k, v);
    return out;
  });
  return app;
}
