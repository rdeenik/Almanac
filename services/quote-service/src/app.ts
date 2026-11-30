import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";

/** 64 KB. */
export const MAX_BODY_BYTES = 64 * 1024;
import { z } from "zod";
import { A2uiRequest, QUOTE_ACTIONS, QuoteId, OpportunityId, CAPACITIES_TB, TERMS_MONTHS, WORKLOADS, DEMO_OPPORTUNITIES, type AccessTokenClaims, type QuoteAction, type Persona } from "@everpure/contracts";
import type { VerifyResult } from "@everpure/auth";
import { wwwAuthenticate, scopesOf } from "@everpure/auth";
import { price, priceForPersona } from "./pricing.js";
import { seedQuote, quoteNameFor, type Quote, type QuoteStore } from "./store.js";
import { openMessages, updateMessages, surfaceId } from "./surface.js";
import { PRODUCTS, productById, validCapacity, DEFAULT_PRODUCT } from "./products.js";
import { manifest, EXAMPLE_NAMES, type ServiceConfig } from "./manifest.js";
import { openapi } from "./openapi.js";
import { serviceVersion } from "./version.js";

export interface Deps {
  store: QuoteStore;
  verify: (req: Request, requiredScope: string) => Promise<VerifyResult>;
  config: ServiceConfig;
  now?: () => number;
}

class HttpError extends Error {
  constructor(readonly status: 400 | 404 | 409, readonly code: string, message: string) { super(message); }
}

const AUTO_APPROVE_MS = 2000;
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const toInt = (v: unknown) => Number(one(v));
const Capacity = z.preprocess(toInt, z.number().refine((n) => (CAPACITIES_TB as readonly number[]).includes(n), "capacity must be one of 100, 200, 350, 500, 750, 1000"));
/** Any 25 TB step within the quote's product range (the Slider and the option table). */
const capacityFor = (productId: string) => z.preprocess(toInt, z.number().refine((n) => validCapacity(productById(productId), n), () => { const p = productById(productId); return { message: `capacity must be a multiple of 25 TB between ${p.min} and ${p.max} for ${p.title} ${p.tag}` }; }));
const ProductId = z.preprocess(one, z.enum(PRODUCTS.map((p) => p.id) as [string, ...string[]]));
const Config = z.discriminatedUnion("field", [
  z.object({ field: z.literal("name"), value: z.preprocess(one, z.string().trim().min(1).max(80)) }),
  z.object({ field: z.literal("connectivity"), value: z.preprocess(one, z.enum(["ETH", "FC"])) }),
  z.object({ field: z.literal("dcPower"), value: z.preprocess(one, z.boolean()) }),
]);
const Term = z.preprocess(toInt, z.number().refine((n) => (TERMS_MONTHS as readonly number[]).includes(n), "term must be 12, 36 or 60"));
const Workload = z.preprocess(one, z.enum(WORKLOADS.map((w) => w.value) as [string, ...string[]]));
const Options = z.array(z.preprocess(toInt, z.number().refine((n) => (CAPACITIES_TB as readonly number[]).includes(n)))).min(1).max(6);
const Step = z.preprocess(toInt, z.number().int().min(0).max(2));

export function createApp(deps: Deps) {
  const now = deps.now ?? Date.now;
  const app = new Hono();

  // No CORS: apps call from their backend. Preflights get no CORS headers.
  app.options("*", (c) => c.body(null, 405));
  // Request bodies are capped before anything parses them: 64 KB by content-length and by the bytes actually read.
  // (zod 3, pinned by @a2ui/*, has a memory advisory for oversized collections; see docs/SECURITY.md.)
  app.use("*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "payload_too_large", message: `Request bodies are limited to ${MAX_BODY_BYTES} bytes.` }, 413) }));
  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status);
    if (err instanceof z.ZodError) return c.json({ error: "invalid_request", message: err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; ") }, 400);
    console.error("quote service error", err instanceof Error ? err.message : "error");
    return c.json({ error: "internal_error" }, 500);
  });

  const auth = async (c: Context, scope: string): Promise<AccessTokenClaims | Response> => {
    const r = await deps.verify(c.req.raw, scope);
    if (!r.ok) return c.json({ error: r.error, message: r.description }, r.status, { "www-authenticate": wwwAuthenticate(r) });
    return r.claims;
  };

  /** Load a quote, seeding Q-1042 on first read, and approving pending quotes lazily after 2 seconds. */
  async function load(id: string): Promise<Quote> {
    let q = await deps.store.get(id);
    if (!q && id === "Q-1042") {
      q = seedQuote(new Date(now()).toISOString());
      await deps.store.put(q);
    }
    if (!q) throw new HttpError(404, "not_found", `Quote ${id} not found`);
    if (q.status === "pending" && q.submittedAt && now() - Date.parse(q.submittedAt) > AUTO_APPROVE_MS) {
      q = { ...q, status: "approved", updatedAt: new Date(now()).toISOString() };
      await deps.store.put(q);
    }
    return q;
  }
  const save = async (q: Quote) => { q.updatedAt = new Date(now()).toISOString(); await deps.store.put(q); };
  const opts = (persona: Persona, viewStep?: number, canWrite = true) => ({ persona, powerSpace: deps.config.powerSpace, viewStep, canWrite });

  // ---------- public ----------
  app.get("/health", (c) => c.json({ ok: true, version: serviceVersion(deps.config.powerSpace) }));
  app.get("/.well-known/service-manifest.json", (c) => c.json(manifest(deps.config)));
  app.get("/openapi.json", (c) => c.json(openapi(deps.config.publicUrl, deps.config.powerSpace)));
  app.get("/examples/:name{[a-z0-9-]+\\.json}", (c) => {
    const name = c.req.param("name").replace(/\.json$/, "");
    if (!EXAMPLE_NAMES.includes(name)) return c.json({ error: "not_found" }, 404);
    const [, step, persona] = /step(\d)-(\w+)$/.exec(name)!;
    const q = { ...seedQuote("2026-01-01T00:00:00.000Z"), step: Number(step) - 1 };
    const m = manifest(deps.config);
    return c.json({
      name,
      description: `Quote flow, step ${step} (${["catalog", "configure", "quote builder"][Number(step) - 1]}), as the ${persona} persona sees it. Generated from the service's real rendering code.`,
      persona,
      catalogs: m.interfaces.a2ui.catalogs.map((x) => `${x.id}@${x.minVersion}`),
      messages: openMessages(q, opts(persona as Persona)),
    });
  });

  // ---------- A2UI ----------
  app.post("/a2ui", async (c) => {
    // Token first: an unauthenticated caller always gets 401, whatever the body. The scope depends on the
    // action, so it is checked after the body is read.
    const claims = await auth(c, "");
    if (claims instanceof Response) return claims;
    const body = A2uiRequest.parse(await c.req.json());
    if (!("action" in body)) throw new HttpError(400, "unsupported", "The quote service accepts A2UI action messages only");
    const { name, context } = body.action;
    const scope = (QUOTE_ACTIONS as Record<string, string>)[name];
    if (!scope) throw new HttpError(400, "unknown_action", `Unknown action ${name}`);
    if (!scopesOf(claims).has(scope)) return c.json({ error: "insufficient_scope", message: `Missing scope ${scope}` }, 403, { "www-authenticate": `Bearer error="insufficient_scope", scope="${scope}"` });
    const persona = claims.persona;
    const canWrite = scopesOf(claims).has("quote:write");
    const quoteId = QuoteId.parse(context.quoteId);
    const q = await load(quoteId);
    const action = name as QuoteAction;

    if (action === "quote.open") {
      const step = context.step === undefined ? undefined : Step.parse(context.step);
      // A writer opening at a step (a link such as "Open quote" at step 2) moves the quote there, like Next and
      // Back do, so the edits that follow re-render on the step they were made on. Readers change nothing.
      if (step !== undefined && canWrite && q.status === "draft" && q.step !== step) {
        q.step = step;
        await save(q);
      }
      return c.json({ messages: openMessages(q, opts(persona, step, canWrite)) });
    }
    if (action === "quote.nextStep" || action === "quote.prevStep") {
      const from = context.fromStep === undefined ? q.step : Step.parse(context.fromStep);
      const to = Math.min(2, Math.max(0, from + (action === "quote.nextStep" ? 1 : -1)));
      // Readers move through the steps without changing the stored quote.
      if (!canWrite) return c.json({ messages: updateMessages(q, opts(persona, to, false)) });
      q.step = to;
      await save(q);
      return c.json({ messages: updateMessages(q, opts(persona)) });
    }
    if (q.status !== "draft") throw new HttpError(409, "quote_locked", `Quote ${q.id} is ${q.status === "pending" ? "submitted for approval" : "approved"}. Edits are closed.`);
    const outcomes: { type: string; [k: string]: unknown }[] = [];
    switch (action) {
      case "quote.setCapacity": {
        q.capacityTb = capacityFor(q.productId).parse(context.capacityTb);
        if (!q.options.includes(q.capacityTb)) q.options = [...q.options, q.capacityTb].sort((a, b) => a - b).slice(-6);
        break;
      }
      case "quote.setTerm": q.termMonths = Term.parse(context.termMonths); break;
      case "quote.setWorkload": q.workload = Workload.parse(context.workload); break;
      case "quote.setOptions": q.options = [...new Set(Options.parse(context.options))].sort((a, b) => a - b); break;
      case "quote.setProduct": {
        q.productId = ProductId.parse(context.productId);
        // Keep the capacity inside the new product's range.
        const p = productById(q.productId);
        if (!validCapacity(p, q.capacityTb)) q.capacityTb = Math.min(p.max, Math.max(p.min, Math.round(q.capacityTb / 25) * 25));
        q.options = q.options.filter((o) => validCapacity(p, o));
        if (!q.options.includes(q.capacityTb)) q.options = [...q.options, q.capacityTb].sort((a, b) => a - b);
        break;
      }
      case "quote.setConfig": {
        const c = Config.parse({ field: context.field, value: context.value });
        if (c.field === "name") q.name = c.value;
        else if (c.field === "connectivity") q.connectivity = c.value;
        else q.dcPower = c.value;
        break;
      }
      case "quote.submit":
        q.status = "pending";
        q.submittedAt = new Date(now()).toISOString();
        q.step = 2;
        outcomes.push({ type: "quote.submitted", quoteId: q.id });
        break;
    }
    await save(q);
    return c.json({ messages: updateMessages(q, opts(persona)), ...(outcomes.length ? { outcomes } : {}) });
  });

  // ---------- service-to-service ----------
  // From the agent: capacity and term are known, the quote opens on the Quote Builder. From a portal's "New quote":
  // only the opportunity, the quote starts as an empty draft on the Catalog step.
  const CreateQuote = z.object({ opportunityId: OpportunityId, capacityTb: Capacity.optional(), termMonths: Term.optional(), workload: Workload.default("vmware"), options: Options.optional() });
  app.post("/quotes", async (c) => {
    const claims = await auth(c, "quote:write");
    if (claims instanceof Response) return claims;
    const parsed = CreateQuote.parse(await c.req.json());
    const sized = parsed.capacityTb !== undefined && parsed.termMonths !== undefined;
    const input = { ...parsed, capacityTb: (parsed.capacityTb ?? 350) as number, termMonths: (parsed.termMonths ?? 36) as number };
    const options = input.options ?? CAPACITIES_TB.filter((tb) => Math.abs(CAPACITIES_TB.indexOf(tb) - CAPACITIES_TB.indexOf(input.capacityTb as never)) <= 1);
    const q: Quote = {
      id: await deps.store.nextId(), opportunityId: input.opportunityId, name: quoteNameFor(input.opportunityId),
      productId: DEFAULT_PRODUCT, connectivity: "ETH", dcPower: false, capacityTb: input.capacityTb, workload: input.workload as string, termMonths: input.termMonths,
      options: [...new Set([...options, input.capacityTb])].sort((a, b) => a - b), step: sized ? 2 : 0, status: "draft", submittedAt: null, updatedAt: "", createdBy: claims.sub,
    };
    await save(q);
    return c.json({ quote: publicQuote(q, claims.persona), caller: { sub: claims.sub, persona: claims.persona }, surfaceId: surfaceId(q.id), outcomes: [{ type: "quote.created", quoteId: q.id }] }, 201);
  });
  app.get("/quotes", async (c) => {
    const claims = await auth(c, "quote:read");
    if (claims instanceof Response) return claims;
    // Without an opportunity: every quote (the portals' Quotes pages), newest first.
    if (c.req.query("opportunityId") === undefined) return c.json({ quotes: (await deps.store.listAll()).map((q) => publicQuote(q, claims.persona)) });
    const opportunityId = OpportunityId.parse(c.req.query("opportunityId"));
    // The demo quote is seeded on first read, so it shows on its opportunity even before anyone opened it.
    if (opportunityId === seedQuote().opportunityId) await load(seedQuote().id);
    const quotes = await deps.store.listByOpportunity(opportunityId);
    return c.json({ opportunityId, quotes: quotes.map((q) => publicQuote(q, claims.persona)) });
  });
  app.get("/quotes/:id", async (c) => {
    const claims = await auth(c, "quote:read");
    if (claims instanceof Response) return claims;
    return c.json(publicQuote(await load(QuoteId.parse(c.req.param("id"))), claims.persona));
  });
  const Preview = z.object({ points: z.array(z.object({ capacityTb: z.number().int().positive().max(100_000), termMonths: Term })).min(1).max(12) });
  app.post("/price-preview", async (c) => {
    const claims = await auth(c, "quote:read");
    if (claims instanceof Response) return claims;
    const { points } = Preview.parse(await c.req.json());
    return c.json({ persona: claims.persona, illustrative: true, prices: points.map((p) => priceForPersona(price(p.capacityTb, p.termMonths as number), claims.persona)) });
  });
  app.post("/reset", async (c) => {
    const claims = await auth(c, "quote:write");
    if (claims instanceof Response) return claims;
    if (!claims.scope.split(" ").includes("demo:reset")) return c.json({ error: "insufficient_scope", message: "Missing scope demo:reset" }, 403);
    await deps.store.delete("Q-1042");
    await deps.store.put(seedQuote(new Date(now()).toISOString()));
    return c.json({ ok: true, reset: ["Q-1042"] });
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}

export function publicQuote(q: Quote, persona: Persona) {
  const product = productById(q.productId);
  const p = priceForPersona(price(q.capacityTb, q.termMonths, product.rateFactor), persona);
  // The amount this persona works with: partner price for partners, net for sellers and customers.
  const total = p.partnerTotal ?? p.netTotal;
  return { id: q.id, opportunityId: q.opportunityId, name: q.name, productId: q.productId, product: { title: product.title, tag: product.tag, rackUnits: product.rackUnits }, capacityTb: q.capacityTb, termMonths: q.termMonths, workload: q.workload, options: q.options, status: q.status, step: q.step, updatedAt: q.updatedAt, total, price: p };
}
