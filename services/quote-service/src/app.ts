import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";

/** 64 KB. */
export const MAX_BODY_BYTES = 64 * 1024;
import { z } from "zod";
import { A2uiRequest, QUOTE_ACTIONS, QuoteId, OpportunityId, CAPACITIES_TB, TERMS_MONTHS, WORKLOADS, FIELDS, fieldByKey, fieldByQuoteKey, parseFieldValue, type AccessTokenClaims, type QuoteAction, type Persona, DESCRIBE_SCOPE } from "@purplestar/contracts";
import type { VerifyResult } from "@purplestar/auth";
import { wwwAuthenticate, scopesOf, parseBearer } from "@purplestar/auth";
import { price, priceForPersona } from "./pricing.js";
import { seedQuote, quoteNameFor, normalize, expiresFrom, type Quote, type QuoteStore } from "./store.js";
import { openMessages, stepMessages, dataMessages, tcoMessages, surfaceId, clampStep } from "./surface.js";
import type { TcoClient } from "./tco-client.js";
import { breakdownOf, customerView, personaTotal, productCards, stats, type ViewCtx } from "./views.js";
import { PRODUCTS, productById, productFor, validCapacity, DEFAULT_PRODUCT } from "./products.js";
import { manifest, EXAMPLE_NAMES, type ServiceConfig } from "./manifest.js";
import { openapi } from "./openapi.js";
import { serviceVersion } from "./version.js";

export interface Deps {
  store: QuoteStore;
  verify: (req: Request, requiredScope: string) => Promise<VerifyResult>;
  config: ServiceConfig;
  now?: () => number;
  /** sales.tco, for the Quote Builder's TCO dialog. Optional: without it the dialog says the estimate is unavailable. */
  tco?: TcoClient;
}

/**
 * Which TCO parts each persona's Quote Builder shows, decided here (never in a portal): sellers get the picker and the
 * table, partners the picker and the chart, customers the chart and the table (no picker).
 */
export function tcoPartsFor(persona: Persona): ("picker" | "chart" | "view")[] {
  return persona === "seller" ? ["picker", "view"] : persona === "partner" ? ["picker", "chart"] : ["chart", "view"];
}
/** The chart's look follows the persona's portal: a theme id the TCO service checks against the token whitelist. */
export const chartThemeFor = (persona: Persona) => (persona === "seller" ? "command-center" : persona === "partner" ? "helix" : "proposal");

class HttpError extends Error {
  constructor(readonly status: 400 | 404 | 409, readonly code: string, message: string) { super(message); }
}

const AUTO_APPROVE_MS = 2000;
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const toInt = (v: unknown) => Number(one(v));
/** Any slider value: a multiple of 25 TB from 100 to 4200 (the standard sizes 100 ... 1000 included). */
const Capacity = z.preprocess(toInt, z.number().refine((n) => parseFieldValue(fieldByKey("capacity"), n) !== undefined, "capacity must be a multiple of 25 TB between 100 and 4200"));
/** The configuration fields a caller may set when creating or previewing a quote (quote-field keys, registry-validated). */
const ConfigFields = z.object(Object.fromEntries(FIELDS.filter((f) => f.quoteKey && !["capacityTb", "termMonths", "workload"].includes(f.quoteKey)).map((f) => [f.quoteKey!, z.unknown().optional().transform((v, ctx) => {
  if (v === undefined) return undefined;
  const parsed = parseFieldValue(f, v);
  if (parsed === undefined) { ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${f.label}: not an allowed value` }); return z.NEVER; }
  return parsed;
})]))).partial();
const ProductId = z.preprocess(one, z.enum(PRODUCTS.map((p) => p.id) as [string, ...string[]]));
const Term = z.preprocess(toInt, z.number().refine((n) => (TERMS_MONTHS as readonly number[]).includes(n), "term must be 12, 36 or 60"));
const Workload = z.preprocess(one, z.enum(WORKLOADS.map((w) => w.value) as [string, ...string[]]));
const Options = z.array(z.preprocess(toInt, z.number().refine((n) => (CAPACITIES_TB as readonly number[]).includes(n)))).min(1).max(6);
/** 1-based (1 Catalog, 2 Configure, 3 Quote Builder). */
const Step = z.preprocess(toInt, z.number().int().min(1).max(3));
/** Before 2.2 surfaces sent a 0-based `fromStep`. */
const LegacyStep = z.preprocess(toInt, z.number().int().min(0).max(2));
const Name = z.preprocess(one, z.string().trim().min(1).max(80));
const DateOnly = z.preprocess(one, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected a date, YYYY-MM-DD").refine((d) => !Number.isNaN(Date.parse(d)), "not a date"));
/** Fields quote.setConfig may change, beyond name and expiry: the shared registry's setConfig fields. */
const CONFIG_FIELDS = new Set(["capacityUnit", "connectivity", "dcPower", "subscriptionLevel", "siteType", "supportTier", "provider", "supportMode", "deliveryOwner", "deliveryModel", "installService", "billingFrequency"]);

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
  const ctx = (q: Quote, persona: Persona, step: number, canWrite: boolean, notice = ""): ViewCtx =>
    ({ q, persona, step: clampStep(step), powerSpace: deps.config.powerSpace, canWrite, notice });
  /** The view context, plus the TCO parts when the step is the Quote Builder. */
  const ctxWithTco = async (token: string | undefined, q: Quote, persona: Persona, step: number, canWrite: boolean, notice = ""): Promise<ViewCtx> => {
    const c = ctx(q, persona, step, canWrite, notice);
    if (c.step !== 3 || !deps.tco || !token) return { ...c, tcoEl: null };
    const tcoEl = await deps.tco.elements(token, {
      prefix: "tco", quoteId: q.id, parts: tcoPartsFor(persona), actionName: "quote.setCompetitor", locked: q.status !== "draft", theme: chartThemeFor(persona),
      capacityTb: q.capacityTb, termMonths: q.termMonths, ownTotal: personaTotal(q, persona), ...(q.competitorVendor ? { vendor: q.competitorVendor, model: q.competitorModel } : {}),
    });
    return { ...c, tcoEl };
  };

  // ---------- public ----------
  // Discovery files (manifest, OpenAPI, examples) go only to Almanac, with its short-lived discovery token.
  const describe = async (c: Context, next: () => Promise<void>) => {
    const r = await deps.verify(c.req.raw, DESCRIBE_SCOPE);
    if (!r.ok) return c.json({ error: r.error, message: r.description }, r.status, { "www-authenticate": wwwAuthenticate(r) });
    await next();
  };

  app.get("/health", (c) => c.json({ ok: true, version: serviceVersion(deps.config.powerSpace) }));
  app.get("/.well-known/service-manifest.json", describe, (c) => c.json(manifest(deps.config)));
  app.get("/openapi.json", describe, (c) => c.json(openapi(deps.config.publicUrl, deps.config.powerSpace)));
  app.get("/examples/:name{[a-z0-9-]+\\.json}", describe, (c) => {
    const name = (c.req.param("name") ?? "").replace(/\.json$/, "");
    if (!EXAMPLE_NAMES.includes(name)) return c.json({ error: "not_found" }, 404);
    const [, step, persona] = /step(\d)-(\w+)$/.exec(name)!;
    const q = { ...seedQuote("2026-01-01T00:00:00.000Z"), step: Number(step) };
    const m = manifest(deps.config);
    return c.json({
      name,
      description: `Quote flow, step ${step} (${["catalog", "configure", "quote builder"][Number(step) - 1]}), as the ${persona} persona sees it with quote:read and quote:write. Generated from the service's real rendering code.`,
      persona,
      catalogs: m.interfaces.a2ui.catalogs.map((x) => `${x.id}@${x.minVersion}`),
      messages: openMessages(ctx(q, persona as Persona, Number(step), true)),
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
    const token = parseBearer(c.req.header("authorization")) ?? undefined;
    // The step the user is on: 1-based `step`, or a 0-based `fromStep` from a surface rendered before 2.2.
    const here = context.step !== undefined ? Step.parse(context.step) : context.fromStep !== undefined ? LegacyStep.parse(context.fromStep) + 1 : q.step;

    if (action === "quote.open") {
      const step = context.step === undefined ? q.step : Step.parse(context.step);
      // A writer opening at a step (a link such as "Open quote" at step 3) moves the quote there, like Next and
      // Back do. Readers change nothing.
      if (canWrite && q.status === "draft" && q.step !== step) { q.step = step; await save(q); }
      return c.json({ messages: openMessages(await ctxWithTco(token, q, persona, step, canWrite)) });
    }
    if (action === "quote.nextStep" || action === "quote.prevStep") {
      const to = clampStep(here + (action === "quote.nextStep" ? 1 : -1));
      // Readers move through the steps without changing the stored quote.
      if (canWrite && q.status === "draft" && q.step !== to) { q.step = to; await save(q); }
      return c.json({ messages: stepMessages(await ctxWithTco(token, q, persona, to, canWrite)) });
    }
    if (action === "quote.setCompetitor") {
      const vendor = String(one(context.vendor) ?? "").slice(0, 80), model = String(one(context.model) ?? "").slice(0, 80);
      if (!vendor) throw new HttpError(400, "invalid_request", "vendor is required");
      // The TCO service validates the pair (and falls back to the vendor's first model); a writer's choice is kept on a draft.
      const what = { ...q, competitorVendor: vendor, competitorModel: model };
      const c3 = await ctxWithTco(token, what, persona, 3, canWrite);
      if (!c3.tcoEl) return c.json({ messages: tcoMessages(c3) });
      if (canWrite && q.status === "draft") { q.competitorVendor = vendor; q.competitorModel = model; await save(q); }
      return c.json({ messages: tcoMessages(c3) });
    }
    if (action === "quote.save") {
      return c.json({ messages: dataMessages(ctx(q, persona, here, canWrite, q.status === "draft" ? `Saved ${q.id}.` : `${q.id} is ${q.status}; nothing to save.`)) });
    }
    if (q.status !== "draft") throw new HttpError(409, "quote_locked", `Quote ${q.id} is ${q.status === "pending" ? "submitted for approval" : "approved"}. Edits are closed.`);
    const outcomes: { type: string; [k: string]: unknown }[] = [];
    let notice = "";
    let resetForm = false;
    switch (action) {
      case "quote.setCapacity": {
        const n = parseFieldValue(fieldByKey("capacity"), context.capacityTb ?? context.value);
        if (typeof n !== "number") throw new HttpError(400, "invalid_request", "capacity must be a multiple of 25 TB between 100 and 4200");
        q.capacityTb = n;
        // A capacity outside the product's range moves the quote to a product that fits.
        if (!validCapacity(productById(q.productId), n)) {
          const fit = productFor(n);
          q.productId = fit.id;
          notice = `Switched to ${fit.title} ${fit.tag} to fit ${n} TB.`;
          resetForm = true;
        }
        if (!q.options.includes(n)) q.options = [...q.options, n].sort((a, b) => a - b).slice(-6);
        break;
      }
      case "quote.setTerm": q.termMonths = Term.parse(context.termMonths ?? context.value) as number; break;
      case "quote.setWorkload": q.workload = Workload.parse(context.workload ?? context.value); break;
      case "quote.setOptions": q.options = [...new Set(Options.parse(context.options) as number[])].sort((a, b) => a - b); break;
      case "quote.setProduct": {
        q.productId = ProductId.parse(context.productId);
        // Keep the capacity inside the new product's range.
        const p = productById(q.productId);
        if (!validCapacity(p, q.capacityTb)) {
          q.capacityTb = Math.min(p.max, Math.max(p.min, Math.round(q.capacityTb / 25) * 25));
          notice = `Capacity adjusted to ${q.capacityTb} TB to fit ${p.title} ${p.tag}.`;
        }
        resetForm = true;
        break;
      }
      case "quote.setConfig": {
        const fieldName = String(one(context.field) ?? "");
        const stored = q as unknown as Record<string, unknown>;
        if (fieldName === "name") q.name = Name.parse(context.value);
        else if (fieldName === "expiresOn") q.expiresOn = DateOnly.parse(context.value);
        else if (CONFIG_FIELDS.has(fieldName)) {
          const f = fieldByQuoteKey(fieldName)!;
          const v = parseFieldValue(f, context.value);
          if (v === undefined) throw new HttpError(400, "invalid_request", `${f.label}: not an allowed value`);
          stored[fieldName] = v;
          if (fieldName === "billingFrequency") q.scheduleGenerated = false;
        } else throw new HttpError(400, "invalid_request", `Unknown field ${fieldName}`);
        break;
      }
      case "quote.generateSchedule":
        q.scheduleGenerated = true;
        break;
      case "quote.submit":
        q.status = "pending";
        q.submittedAt = new Date(now()).toISOString();
        q.step = 3;
        outcomes.push({ type: "quote.submitted", quoteId: q.id });
        notice = `Submitted ${q.id} for approval.`;
        break;
    }
    await save(q);
    return c.json({ messages: dataMessages(ctx(q, persona, here, canWrite, notice), { resetForm }), ...(outcomes.length ? { outcomes } : {}) });
  });

  // ---------- service-to-service ----------
  // From the agent: capacity and term are known, the quote opens on the Quote Builder. From a portal's "New quote":
  // only the opportunity, the quote starts as a default draft on the Catalog step.
  const CreateQuote = z.object({ opportunityId: OpportunityId, capacityTb: Capacity.optional(), termMonths: Term.optional(), workload: Workload.default("vmware"), options: Options.optional(), productId: ProductId.optional(), name: Name.optional() }).merge(ConfigFields);
  app.post("/quotes", async (c) => {
    const claims = await auth(c, "quote:write");
    if (claims instanceof Response) return claims;
    const parsed = CreateQuote.parse(await c.req.json());
    const sized = parsed.capacityTb !== undefined && parsed.termMonths !== undefined;
    const capacityTb = (parsed.capacityTb ?? 350) as number, termMonths = (parsed.termMonths ?? 36) as number;
    const options = (parsed.options as number[] | undefined) ?? CAPACITIES_TB.filter((tb) => Math.abs(CAPACITIES_TB.indexOf(tb) - CAPACITIES_TB.indexOf(capacityTb as never)) <= 1);
    const at = new Date(now()).toISOString();
    const config = Object.fromEntries(Object.entries(parsed).filter(([k, v]) => v !== undefined && fieldByQuoteKey(k) && !["capacityTb", "termMonths", "workload"].includes(k)));
    // A requested product must fit the capacity; otherwise the cheapest fitting one is used.
    const asked = parsed.productId ? productById(parsed.productId as string) : undefined;
    const productId = asked && validCapacity(asked, capacityTb) ? asked.id : sized ? productFor(capacityTb).id : DEFAULT_PRODUCT;
    const q = normalize({
      ...config,
      v: 2, id: await deps.store.nextId(), opportunityId: parsed.opportunityId as string, name: (parsed.name as string | undefined) ?? quoteNameFor(parsed.opportunityId as string),
      productId, capacityTb, workload: parsed.workload as string, termMonths,
      options: [...new Set([...options, capacityTb])].sort((a, b) => a - b), step: sized ? 3 : 1, status: "draft", submittedAt: null, updatedAt: at, createdBy: claims.sub, expiresOn: expiresFrom(at),
    });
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
  // sales.proposal records the proposal's capability URL with the CALLER's token, so the caller's own quote:write
  // decides whether a proposal can be attached. https only (http only for localhost in local dev).
  const ProposalUrl = z.object({ url: z.string().max(600).url().refine((u) => { const x = new URL(u); return x.protocol === "https:" || (x.protocol === "http:" && ["localhost", "127.0.0.1"].includes(x.hostname)); }, "url must be https") });
  app.post("/quotes/:id/proposal", async (c) => {
    const claims = await auth(c, "quote:write");
    if (claims instanceof Response) return claims;
    const q = await load(QuoteId.parse(c.req.param("id")));
    q.proposalUrl = ProposalUrl.parse(await c.req.json()).url;
    await save(q);
    return c.json(publicQuote(q, claims.persona));
  });
  const Preview = z.object({ points: z.array(z.object({ capacityTb: z.number().int().positive().max(100_000), termMonths: Term })).min(1).max(12) });
  app.post("/price-preview", async (c) => {
    const claims = await auth(c, "quote:read");
    if (claims instanceof Response) return claims;
    const { points } = Preview.parse(await c.req.json());
    return c.json({ persona: claims.persona, illustrative: true, prices: points.map((p) => priceForPersona(price(p.capacityTb, p.termMonths as number), claims.persona)) });
  });
  // A configuration that isn't stored yet (the chat wizard's summary and catalog): persona stats and catalog cards,
  // computed by the same code as the quote flow. Nothing is stored.
  const PreviewQuote = z.object({ capacityTb: Capacity.default(350), termMonths: Term.default(36), workload: Workload.default("vmware"), productId: ProductId.optional() }).merge(ConfigFields);
  app.post("/preview", async (c) => {
    const claims = await auth(c, "quote:read");
    if (claims instanceof Response) return claims;
    const b = PreviewQuote.parse(await c.req.json());
    const capacityTb = b.capacityTb as number, termMonths = b.termMonths as number;
    const asked = b.productId ? productById(b.productId as string) : undefined;
    const productId = asked && validCapacity(asked, capacityTb) ? asked.id : productFor(capacityTb).id;
    const config = Object.fromEntries(Object.entries(b).filter(([k, v]) => v !== undefined && fieldByQuoteKey(k) && !["capacityTb", "termMonths", "workload"].includes(k)));
    const q = normalize({ ...config, v: 2, id: "Q-0000", opportunityId: "preview", capacityTb, termMonths, workload: b.workload as string, productId, status: "draft", updatedAt: new Date(now()).toISOString() });
    const p = productById(productId);
    return c.json({ persona: claims.persona, illustrative: true, productId, product: `${p.title} ${p.tag}`, stats: stats(q, claims.persona), products: productCards(claims.persona, termMonths) });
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
  // The amount this persona works with: net for sellers, partner price for partners, customer price for customers.
  const total = personaTotal(q, persona, breakdownOf(q, product));
  return {
    id: q.id, opportunityId: q.opportunityId, name: q.name, productId: q.productId, product: { title: product.title, tag: product.tag, rackUnits: product.rackUnits },
    capacityTb: q.capacityTb, termMonths: q.termMonths, workload: q.workload, options: q.options, status: q.status, step: q.step, updatedAt: q.updatedAt,
    subscriptionLevel: q.subscriptionLevel, billingFrequency: q.billingFrequency, expiresOn: q.expiresOn, total, price: p,
    competitorVendor: q.competitorVendor, competitorModel: q.competitorModel, proposalUrl: q.proposalUrl || null,
    // Customers (the proposal) get their own line items; other personas use the A2UI surface.
    ...(persona === "customer" ? { customer: customerView(q) } : {}),
  };
}
