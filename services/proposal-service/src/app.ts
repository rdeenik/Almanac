import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { A2uiRequest, PROPOSAL_ACTIONS, QuoteId, type AccessTokenClaims } from "@everpure/contracts";
import { parseBearer, wwwAuthenticate, scopesOf, type VerifyResult } from "@everpure/auth";
import { proposalMessages } from "./surface.js";
import { UpstreamError, type Upstreams, type CustomerQuote } from "./clients.js";
import { manifest, EXAMPLE_NAMES, PROPOSAL_VERSION } from "./manifest.js";

/** 64 KB. */
export const MAX_BODY_BYTES = 64 * 1024;

export interface Deps {
  verify: (req: Request, requiredScope: string) => Promise<VerifyResult>;
  upstreams: Upstreams;
  config: { serviceId: string; publicUrl: string; tokenIssuer: string };
}

export function createApp(deps: Deps) {
  const app = new Hono();
  app.options("*", (c) => c.body(null, 405));
  app.use("*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "payload_too_large", message: `Request bodies are limited to ${MAX_BODY_BYTES} bytes.` }, 413) }));
  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: "invalid_request", message: err.issues.map((i) => i.message).join("; ") }, 400);
    if (err instanceof UpstreamError) return c.json({ error: "upstream", message: err.message }, err.status === 404 ? 404 : err.status === 401 || err.status === 403 ? 403 : err.status === 503 ? 503 : 502);
    console.error("proposal error", err instanceof Error ? err.message : "error");
    return c.json({ error: "internal_error" }, 500);
  });
  const auth = async (c: Context, scope: string): Promise<AccessTokenClaims | Response> => {
    const r = await deps.verify(c.req.raw, scope);
    if (!r.ok) return c.json({ error: r.error, message: r.description }, r.status, { "www-authenticate": wwwAuthenticate(r) });
    return r.claims;
  };

  app.get("/health", (c) => c.json({ ok: true, version: PROPOSAL_VERSION }));
  app.get("/.well-known/service-manifest.json", (c) => c.json(manifest(deps.config)));
  app.get("/examples/:name{[a-z0-9-]+\\.json}", (c) => {
    const name = c.req.param("name").replace(/\.json$/, "");
    if (!EXAMPLE_NAMES.includes(name)) return c.json({ error: "not_found" }, 404);
    const q: CustomerQuote = { id: "Q-1042", name: "Northwind Health: VMware refresh", opportunityId: "006-8KX2", capacityTb: 350, termMonths: 36, workload: "vmware", status: "draft", product: { title: "TessArray", tag: "//C70-R4", rackUnits: 3 }, price: { listMonthly: 4900, listTotal: 176400, netMonthly: 3430, netTotal: 123480 } };
    const m = manifest(deps.config);
    return c.json({ name, description: "The proposal page for Q-1042 (without the embedded TCO surface). Generated from the service's real rendering code.", persona: "customer", catalogs: m.interfaces.a2ui.catalogs.map((x) => `${x.id}@${x.minVersion}`), messages: proposalMessages(q, []) });
  });

  app.post("/a2ui", async (c) => {
    const claims = await auth(c, "");
    if (claims instanceof Response) return claims;
    const body = A2uiRequest.parse(await c.req.json());
    if (!("action" in body)) return c.json({ error: "unsupported", message: "The proposal service accepts A2UI action messages only" }, 400);
    const { name, context } = body.action;
    const scope = (PROPOSAL_ACTIONS as Record<string, string>)[name];
    if (!scope) return c.json({ error: "unknown_action", message: `Unknown action ${name}` }, 400);
    if (!scopesOf(claims).has(scope)) return c.json({ error: "insufficient_scope", message: `Missing scope ${scope}` }, 403, { "www-authenticate": `Bearer error="insufficient_scope", scope="${scope}"` });
    const quoteId = QuoteId.parse(context.quoteId);
    // The caller must be able to read the quote with its own token before anything is shown or reported.
    await deps.upstreams.checkAccess(parseBearer(c.req.header("authorization"))!, quoteId);
    if (name === "proposal.create") return c.json({ messages: [], outcomes: [{ type: "proposal.created", quoteId }] });
    const [q, tco] = await Promise.all([deps.upstreams.customerQuote(quoteId), deps.upstreams.customerTco(quoteId)]);
    return c.json({ messages: proposalMessages(q, tco.messages) });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
