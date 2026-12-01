import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { A2uiRequest, DEMO_OPPORTUNITIES, PROPOSAL_ACTIONS, QuoteId, WORKLOADS, type AccessTokenClaims, DESCRIBE_SCOPE } from "@purplestar/contracts";
import { parseBearer, wwwAuthenticate, scopesOf, signShareToken, type VerifyResult } from "@purplestar/auth";
import { proposalMessages } from "./surface.js";
import { UpstreamError, type Upstreams, type CustomerQuote } from "./clients.js";
import { manifest, EXAMPLE_NAMES, PROPOSAL_VERSION } from "./manifest.js";

/** 64 KB. */
export const MAX_BODY_BYTES = 64 * 1024;

export interface Deps {
  verify: (req: Request, requiredScope: string) => Promise<VerifyResult>;
  upstreams: Upstreams;
  config: { serviceId: string; publicUrl: string; tokenIssuer: string };
  /** The proposal portal's public URL and the secret shared with it for capability links. Without them proposal.create answers 503. */
  share?: { portalUrl: string; secret: string };
  now?: () => number;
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

  // Discovery files (manifest, OpenAPI, examples) go only to Almanac, with its short-lived discovery token.
  const describe = async (c: Context, next: () => Promise<void>) => {
    const r = await deps.verify(c.req.raw, DESCRIBE_SCOPE);
    if (!r.ok) return c.json({ error: r.error, message: r.description }, r.status, { "www-authenticate": wwwAuthenticate(r) });
    await next();
  };

  app.get("/health", (c) => c.json({ ok: true, version: PROPOSAL_VERSION }));
  app.get("/.well-known/service-manifest.json", describe, (c) => c.json(manifest(deps.config)));
  app.get("/examples/:name{[a-z0-9-]+\\.json}", describe, (c) => {
    const name = (c.req.param("name") ?? "").replace(/\.json$/, "");
    if (!EXAMPLE_NAMES.includes(name)) return c.json({ error: "not_found" }, 404);
    const q: CustomerQuote = { id: "Q-1042", name: "Northwind refresh quote", opportunityId: "006-8KX2", capacityTb: 350, termMonths: 36, workload: "vmware", status: "draft", product: { title: "PurpleBlock", tag: "//Stor65", rackUnits: 3 }, price: { listMonthly: 4900, listTotal: 176400, netMonthly: 3430, netTotal: 123480 } };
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
    if (name === "proposal.create") {
      if (!deps.share) return c.json({ error: "not_configured", message: "The proposal portal isn't set up yet (PROPOSAL_PORTAL_URL, PROPOSAL_SHARE_SECRET)." }, 503);
      const t = await signShareToken(deps.share.secret, "proposal", quoteId, Math.floor((deps.now ?? Date.now)() / 1000));
      const url = `${deps.share.portalUrl.replace(/\/$/, "")}/proposals/${encodeURIComponent(quoteId)}?t=${t}`;
      // Stored on the quote with the caller's own token: their quote:write decides, and every portal then sees the link.
      await deps.upstreams.setProposalUrl(parseBearer(c.req.header("authorization"))!, quoteId, url);
      const sid = `quote-${quoteId}`;
      return c.json({
        // Extends the quote surface's proposal box in place (shared ids: proposalBox, proposalText, proposalBtn).
        messages: [
          { version: "1.0", updateComponents: { surfaceId: sid, components: [
            { id: "proposalBox", component: "Column", children: ["proposalText", "proposalBtn"] },
            { id: "proposalText", component: "Text", text: `The proposal for ${quoteId} is ready: a standalone page with the customer's prices and the TCO comparison. Anyone with the link can open it for 30 days.` },
            { id: "proposalBtn", component: "Button", child: "proposalBtnText", variant: "primary", action: { event: { name: "portal.openUrl", context: { url } } } },
            { id: "proposalBtnText", component: "Text", text: "Open proposal ↗" },
          ] } },
          { version: "1.0", updateDataModel: { surfaceId: sid, path: "/view/documentsCount", value: 1 } },
        ],
        outcomes: [{ type: "proposal.created", quoteId, url }],
      });
    }
    const [q, tco] = await Promise.all([deps.upstreams.customerQuote(quoteId), deps.upstreams.customerTco(quoteId)]);
    return c.json({ messages: proposalMessages(q, tco.messages) });
  });

  // The proposal portal's data: customer view and TCO for one quote. Only for customer-persona callers (the proposal
  // portal's own credentials), and read with this service's own customer credentials, so no other price can appear.
  app.get("/proposals/:quoteId/data", async (c) => {
    const claims = await auth(c, "proposal:read");
    if (claims instanceof Response) return claims;
    if (claims.persona !== "customer") return c.json({ error: "forbidden", message: "Proposal data is for the customer persona only" }, 403);
    const q = await deps.upstreams.customerQuote(QuoteId.parse(c.req.param("quoteId")));
    const tco = await deps.upstreams.customerTcoParts(q).catch(() => null);
    const opp = DEMO_OPPORTUNITIES.find((o) => o.id === q.opportunityId);
    const t = tco?.dataModel.tco as { chart?: string; figures?: { label: string; value: string }[]; rows?: { id: string; cells: Record<string, string> }[] } | undefined;
    const competitor = (tco?.components as { id: string; columns?: { key: string; label: string }[] }[] | undefined)?.find((x) => x.id === "tco_table")?.columns?.[2]?.label ?? null;
    return c.json({
      quote: { id: q.id, name: q.name, opportunityId: q.opportunityId, account: opp?.account ?? null, opportunityName: opp?.name ?? null, capacityTb: q.capacityTb, termMonths: q.termMonths,
        workload: q.workload, workloadLabel: WORKLOADS.find((w) => w.value === q.workload)?.label ?? q.workload, product: q.product, status: q.status },
      customer: q.customer ?? null,
      tco: t ? { competitor, chart: t.chart ?? null, figures: t.figures ?? [], rows: t.rows ?? [] } : null,
      illustrative: true,
    });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
