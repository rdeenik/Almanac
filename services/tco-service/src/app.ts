import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { A2uiRequest, TCO_ACTIONS, QuoteId, type AccessTokenClaims, type Persona, DESCRIBE_SCOPE } from "@purplestar/contracts";
import { parseBearer, wwwAuthenticate, scopesOf, type VerifyResult } from "@purplestar/auth";
import { tcoMessages, DEFAULT_PICK, validPick, type Pick } from "./surface.js";
import { COMPETITORS } from "./tco.js";
import { UpstreamError, type QuoteReader, type QuoteView } from "./quote-client.js";
import { manifest, EXAMPLE_NAMES, TCO_VERSION } from "./manifest.js";
import { buildElements, type ElementsRequest } from "./elements.js";
import { CHART_THEME_IDS } from "./chart.js";
import { CATALOG_IDS } from "@purplestar/contracts";

/** 64 KB. */
export const MAX_BODY_BYTES = 64 * 1024;

export interface Deps {
  verify: (req: Request, requiredScope: string) => Promise<VerifyResult>;
  quotes: QuoteReader;
  config: { serviceId: string; publicUrl: string; tokenIssuer: string };
}

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const Text = z.preprocess(one, z.string().min(1).max(80));

const EXAMPLE_ELEMENTS: ElementsRequest = { prefix: "tco", quoteId: "Q-1042", parts: ["picker", "chart"], actionName: "quote.setCompetitor", locked: false, theme: "helix", capacityTb: 350, termMonths: 36, ownTotal: 123480, pick: DEFAULT_PICK };

export function createApp(deps: Deps) {
  const app = new Hono();
  app.options("*", (c) => c.body(null, 405));
  app.use("*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "payload_too_large", message: `Request bodies are limited to ${MAX_BODY_BYTES} bytes.` }, 413) }));
  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: "invalid_request", message: err.issues.map((i) => i.message).join("; ") }, 400);
    if (err instanceof UpstreamError) return c.json({ error: "quote_service", message: `The quote service said: ${err.message}` }, err.status === 404 ? 404 : err.status === 401 || err.status === 403 ? 403 : 502);
    console.error("tco error", err instanceof Error ? err.message : "error");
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

  app.get("/health", (c) => c.json({ ok: true, version: TCO_VERSION }));
  app.get("/.well-known/service-manifest.json", describe, (c) => c.json(manifest(deps.config)));
  app.get("/examples/:name{[a-z0-9-]+\\.json}", describe, (c) => {
    const name = (c.req.param("name") ?? "").replace(/\.json$/, "");
    if (!EXAMPLE_NAMES.includes(name)) return c.json({ error: "not_found" }, 404);
    const m0 = manifest(deps.config);
    if (name === "tco-elements-partner") {
      const el = buildElements({ ...EXAMPLE_ELEMENTS, parts: ["picker", "chart"] }, "partner");
      return c.json({
        name, persona: "partner", catalogs: m0.interfaces.a2ui.catalogs.map((x) => `${x.id}@${x.minVersion}`),
        description: "POST /elements for Q-1042 with parts picker and chart, as a host places them (here in a bare Column). Generated from the service's real rendering code.",
        messages: [
          { version: "1.0", createSurface: { surfaceId: "tco-elements-example", catalogId: CATALOG_IDS.salesV2 } },
          { version: "1.0", updateComponents: { surfaceId: "tco-elements-example", components: [{ id: "root", component: "Column", children: [el.roots.picker!, el.roots.chart!, el.roots.note!] }, ...el.components] } },
          { version: "1.0", updateDataModel: { surfaceId: "tco-elements-example", path: "/", value: el.dataModel } },
        ],
      });
    }
    const persona = name.endsWith("customer") ? "customer" : "seller";
    const q: QuoteView = { id: "Q-1042", name: "Northwind refresh quote", productId: "purpleblock-stor65", capacityTb: 350, termMonths: 36, workload: "vmware", price: { netTotal: 123480 } };
    const m = manifest(deps.config);
    return c.json({ name, description: `TCO comparison for Q-1042 as the ${persona} sees it. Generated from the service's real rendering code.`, persona, catalogs: m.interfaces.a2ui.catalogs.map((x) => `${x.id}@${x.minVersion}`), messages: tcoMessages(q, persona as Persona, DEFAULT_PICK, true) });
  });

  app.post("/a2ui", async (c) => {
    const claims = await auth(c, "");
    if (claims instanceof Response) return claims;
    const body = A2uiRequest.parse(await c.req.json());
    if (!("action" in body)) return c.json({ error: "unsupported", message: "The TCO service accepts A2UI action messages only" }, 400);
    const { name, context } = body.action;
    const scope = (TCO_ACTIONS as Record<string, string>)[name];
    if (!scope) return c.json({ error: "unknown_action", message: `Unknown action ${name}` }, 400);
    if (!scopesOf(claims).has(scope)) return c.json({ error: "insufficient_scope", message: `Missing scope ${scope}` }, 403, { "www-authenticate": `Bearer error="insufficient_scope", scope="${scope}"` });
    const quoteId = QuoteId.parse(context.quoteId);
    const token = parseBearer(c.req.header("authorization"))!;
    const q = await deps.quotes.get(token, quoteId);
    let pick: Pick = DEFAULT_PICK;
    if (name === "tco.setCompetitor") {
      if (claims.persona === "customer") return c.json({ error: "forbidden", message: "Customers see the default comparison only" }, 403);
      const vendor = Text.parse(context.vendor);
      const model = Text.parse(context.model);
      // A new vendor resets the model to that vendor's first model.
      const known = COMPETITORS.find((x) => x.vendor === vendor);
      if (!known) return c.json({ error: "invalid_request", message: `Unknown competitor ${vendor}` }, 400);
      pick = validPick({ vendor, model }) ? { vendor, model } : { vendor, model: known.models[0] };
    }
    return c.json({ messages: tcoMessages(q, claims.persona, pick, name === "tco.open") });
  });

  // Parts for a host surface (the quote service's TCO dialog). The host sends what the TCO needs, including the
  // caller's own price; the caller's token (forwarded by the host) must carry tco:read. Nothing is stored.
  const Elements = z.object({
    prefix: z.string().regex(/^[a-z][a-zA-Z0-9]{0,15}$/),
    quoteId: QuoteId,
    parts: z.array(z.enum(["picker", "chart", "view"])).min(1).max(3),
    actionName: z.string().regex(/^[a-z]+\.[a-zA-Z]+$/).max(40),
    locked: z.boolean().default(false),
    theme: z.enum(CHART_THEME_IDS as [string, ...string[]]),
    capacityTb: z.number().int().positive().max(100_000),
    termMonths: z.number().int().refine((n) => [12, 36, 60].includes(n), "term must be 12, 36 or 60"),
    ownTotal: z.number().nonnegative().max(1e9),
    vendor: z.string().max(80).optional(),
    model: z.string().max(80).optional(),
  });
  app.post("/elements", async (c) => {
    const claims = await auth(c, "tco:read");
    if (claims instanceof Response) return claims;
    const b = Elements.parse(await c.req.json());
    const known = b.vendor ? COMPETITORS.find((x) => x.vendor === b.vendor) : undefined;
    if (b.vendor && !known) return c.json({ error: "invalid_request", message: `Unknown competitor ${b.vendor}` }, 400);
    // A model that doesn't belong to the vendor (the vendor just changed) falls back to the vendor's first model.
    const pick = known ? (validPick({ vendor: known.vendor, model: b.model ?? "" }) ? { vendor: known.vendor, model: b.model! } : { vendor: known.vendor, model: known.models[0] }) : DEFAULT_PICK;
    const req: ElementsRequest = { ...b, theme: b.theme as ElementsRequest["theme"], pick };
    return c.json(buildElements(req, claims.persona));
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
