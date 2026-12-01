import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { A2uiRequest, AGENT_ACTIONS, DEMO_OPPORTUNITIES, CAPACITIES_TB, TERMS_MONTHS, cfgToQuoteFields, completeCfg, type AccessTokenClaims, type DemoOpportunity, DESCRIBE_SCOPE } from "@purplestar/contracts";
import { parseBearer, wwwAuthenticate, type VerifyResult } from "@purplestar/auth";
import { fromLlm, matchOpportunity, parseIntent, sliderCapacity, type Intent, type LlmIntent } from "./intent.js";
import { HELP, STEP_IDS, compareReply, createdReply, fieldsStep, opportunityStep, summaryStep, textReply, type StepId } from "./replies.js";
import { QuoteServiceError, type QuoteClient } from "./quote-client.js";
import { manifest, EXAMPLE_NAMES, AGENT_VERSION, exampleMessages } from "./manifest.js";

/** 64 KB. */
export const MAX_BODY_BYTES = 64 * 1024;

export interface Deps {
  verify: (req: Request, requiredScope: string) => Promise<VerifyResult>;
  quotes: QuoteClient;
  config: { serviceId: string; publicUrl: string; tokenIssuer: string };
  /** Optional LLM intent extraction. Falls back to the scripted parser on any failure. */
  llm?: (text: string) => Promise<LlmIntent | null>;
}

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const Capacity = z.preprocess((v) => Number(one(v)), z.number().refine((n) => (CAPACITIES_TB as readonly number[]).includes(n), "Pick one of the standard capacities"));
const Term = z.preprocess((v) => Number(one(v)), z.number().refine((n) => (TERMS_MONTHS as readonly number[]).includes(n), "Term must be 12, 36 or 60 months"));
const oppById = (id: unknown): DemoOpportunity | undefined => DEMO_OPPORTUNITIES.find((o) => o.id === id);

export function createApp(deps: Deps) {
  const app = new Hono();
  app.options("*", (c) => c.body(null, 405));
  // Request bodies are capped before anything parses them: 64 KB by content-length and by the bytes actually read.
  app.use("*", bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json({ error: "payload_too_large", message: `Request bodies are limited to ${MAX_BODY_BYTES} bytes.` }, 413) }));
  app.onError((err, c) => {
    if (err instanceof z.ZodError) return c.json({ error: "invalid_request", message: err.issues.map((i) => i.message).join("; ") }, 400);
    if (err instanceof QuoteServiceError) return c.json({ error: "quote_service", message: `The quote service said: ${err.message}` }, err.status === 401 || err.status === 403 ? 403 : 502);
    console.error("agent error", err instanceof Error ? err.message : "error");
    return c.json({ error: "internal_error" }, 500);
  });
  const auth = async (c: Context): Promise<AccessTokenClaims | Response> => {
    const r = await deps.verify(c.req.raw, "agent:chat");
    if (!r.ok) return c.json({ error: r.error, message: r.description }, r.status, { "www-authenticate": wwwAuthenticate(r) });
    return r.claims;
  };

  // Discovery files (manifest, OpenAPI, examples) go only to Almanac, with its short-lived discovery token.
  const describe = async (c: Context, next: () => Promise<void>) => {
    const r = await deps.verify(c.req.raw, DESCRIBE_SCOPE);
    if (!r.ok) return c.json({ error: r.error, message: r.description }, r.status, { "www-authenticate": wwwAuthenticate(r) });
    await next();
  };

  app.get("/health", (c) => c.json({ ok: true, version: AGENT_VERSION }));
  app.get("/.well-known/service-manifest.json", describe, (c) => c.json(manifest(deps.config)));
  app.get("/examples/:name{[a-z0-9-]+\\.json}", describe, (c) => {
    const name = (c.req.param("name") ?? "").replace(/\.json$/, "");
    if (!EXAMPLE_NAMES.includes(name)) return c.json({ error: "not_found" }, 404);
    const catalogs = manifest(deps.config).interfaces.a2ui.catalogs.map((x) => `${x.id}@${x.minVersion}`);
    return c.json({ name, catalogs, ...exampleMessages(name) });
  });

  /**
   * One wizard step. The configuration is validated by the shared schema and completed from its defaults; no quote
   * work happens before an opportunity is chosen. Prices come from sales.quote with the caller's token.
   */
  async function render(token: string, step: StepId, rawCfg: unknown, opts: { first?: boolean; prefilled?: string[]; notice?: string } = {}) {
    const done = completeCfg(rawCfg);
    if (!done.ok) return { status: 400, messages: textReply(`I couldn't read those values (${done.errors[0]}). Please pick again.`) };
    const cfg = done.cfg;
    const prefilled = opts.prefilled ?? [];
    if (step === "opportunity") return { status: 200, messages: opportunityStep(cfg, prefilled, opts.notice) };
    const opp = oppById(cfg.opportunityId);
    if (!opp) return { status: 200, messages: opportunityStep(cfg, prefilled, "Please choose an opportunity first. ") };
    const fields = cfgToQuoteFields(cfg);
    if (step === "summary") {
      const p = await deps.quotes.preview(token, fields);
      const terms = await deps.quotes.pricePreview(token, TERMS_MONTHS.map((termMonths) => ({ capacityTb: Number(fields.capacityTb), termMonths })));
      return { status: 200, messages: summaryStep(cfg, opp, p.product, p.stats, terms) };
    }
    const products = step === "catalog" ? (await deps.quotes.preview(token, fields)).products : [];
    return { status: 200, messages: fieldsStep(step, cfg, opp, prefilled, products, !!opts.first) };
  }

  async function compare(token: string, capacityTb: number, workload: string) {
    const tb = sliderCapacity(capacityTb);
    const rows = await deps.quotes.pricePreview(token, TERMS_MONTHS.map((termMonths) => ({ capacityTb: tb, termMonths })));
    return compareReply(tb, workload, rows);
  }

  app.post("/a2ui", async (c) => {
    const claims = await auth(c);
    if (claims instanceof Response) return claims;
    const token = parseBearer(c.req.header("authorization"))!;
    const body = A2uiRequest.parse(await c.req.json());

    // ---- chat text: prefill /cfg, then ask for the opportunity unless the text names one ----
    if ("text" in body) {
      let intent: Intent | null = null;
      if (deps.llm) { const l = await deps.llm(body.text).catch(() => null); if (l) intent = fromLlm(l); }
      intent ??= parseIntent(body.text);
      if (intent.kind === "compare") return c.json({ messages: await compare(token, intent.capacityTb, intent.workload) });
      const named = matchOpportunity(body.text);
      if (intent.kind === "help" && !named) return c.json({ messages: textReply(HELP) });
      const prefill = intent.kind === "flow" ? intent.cfg : {};
      const r = await render(token, named ? "catalog" : "opportunity", { ...prefill, ...(named ? { opportunityId: named.id } : {}) }, { first: true, prefilled: Object.keys(prefill) });
      return c.json({ messages: r.messages }, r.status as 200);
    }

    // ---- actions ----
    const { name, context, surfaceId } = body.action;
    if (!(name in AGENT_ACTIONS)) return c.json({ error: "unknown_action", message: `Unknown action ${name}` }, 400);
    // The whole configuration comes back from a wizard step; Compare terms and 2.0 surfaces send flat values.
    const cfgIn = (context.cfg && typeof context.cfg === "object" ? context.cfg : {
      capacity: context.capacity ?? context.capacityTb, term: context.term ?? context.termMonths, workload: context.workload, opportunityId: context.opportunityId,
    }) as Record<string, unknown>;
    switch (name) {
      case "agent.chat":
        return c.json({ messages: textReply(HELP) });
      case "agent.goto": {
        const to = String(one(context.to) ?? "") as StepId;
        if (!STEP_IDS.includes(to)) return c.json({ messages: textReply("I don't know that step.") }, 400);
        const r = await render(token, to, cfgIn, { first: to === "catalog" });
        return c.json({ messages: r.messages }, r.status as 200);
      }
      case "agent.selectOption":
        return c.json({ messages: [{ version: "1.0", updateDataModel: { surfaceId, path: "/selectedCapacity", value: String(Capacity.parse(context.capacityTb)) } }] });
      case "agent.compareTerms":
        return c.json({ messages: await compare(token, Number(one(context.capacityTb ?? context.capacity) ?? 350), String(one(context.workload) ?? "vmware")) });
      case "agent.createQuote": {
        if (!context.cfg) Term.parse(cfgIn.term ?? 36); // a 2.0 surface: keep its term check
        const done = completeCfg(cfgIn);
        if (!done.ok) return c.json({ messages: textReply(`I couldn't read the configuration (${done.errors[0]}).`) }, 400);
        const opp = oppById(done.cfg.opportunityId);
        if (!opp) {
          const r = await render(token, "opportunity", cfgIn, { notice: "I need an opportunity before I can create a quote. " });
          return c.json({ messages: r.messages }, 400);
        }
        const fields = cfgToQuoteFields(done.cfg);
        const created = await deps.quotes.createQuote(token, { ...fields, opportunityId: opp.id, capacityTb: Number(fields.capacityTb), termMonths: Number(fields.termMonths), workload: String(fields.workload) });
        return c.json({ messages: createdReply(created.quote.id, opp, done.cfg), outcomes: [{ type: "quote.created", quoteId: created.quote.id, caller: created.caller }] });
      }
    }
    return c.json({ error: "unknown_action" }, 400);
  });

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}

