import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";

/** 64 KB. */
export const MAX_BODY_BYTES = 64 * 1024;
import { z } from "zod";
import { A2uiRequest, AGENT_ACTIONS, DEMO_OPPORTUNITIES, CAPACITIES_TB, TERMS_MONTHS, type AccessTokenClaims } from "@everpure/contracts";
import { parseBearer, wwwAuthenticate, type VerifyResult } from "@everpure/auth";
import { parseIntent, nearbyPoints, snapCapacity, type Intent } from "./intent.js";
import { optionsSurface, textSurface, createdSurface, workloadLabel, HELP } from "./surface.js";
import { QuoteServiceError, type QuoteClient } from "./quote-client.js";
import { manifest, EXAMPLE_NAMES, AGENT_VERSION } from "./manifest.js";

export interface Deps {
  verify: (req: Request, requiredScope: string) => Promise<VerifyResult>;
  quotes: QuoteClient;
  config: { serviceId: string; publicUrl: string; tokenIssuer: string };
  /** Optional LLM intent extraction. Falls back to the scripted parser on any failure. */
  llm?: (text: string) => Promise<Intent | null>;
}

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);
const Capacity = z.preprocess((v) => Number(one(v)), z.number().refine((n) => (CAPACITIES_TB as readonly number[]).includes(n), "Pick one of the standard capacities"));
const Term = z.preprocess((v) => Number(one(v)), z.number().refine((n) => (TERMS_MONTHS as readonly number[]).includes(n), "Term must be 12, 36 or 60 months"));
const newSurfaceId = () => `chat-${crypto.randomUUID().slice(0, 8)}`;
const DEFAULT_OPPORTUNITY = DEMO_OPPORTUNITIES.find((o) => !o.quoteId)!.id;

export function createApp(deps: Deps) {
  const app = new Hono();
  app.options("*", (c) => c.body(null, 405));
  // Request bodies are capped before anything parses them: 64 KB by content-length and by the bytes actually read.
  // (zod 3, pinned by @a2ui/*, has a memory advisory for oversized collections; see docs/SECURITY.md.)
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

  app.get("/health", (c) => c.json({ ok: true, version: AGENT_VERSION }));
  app.get("/.well-known/service-manifest.json", (c) => c.json(manifest(deps.config)));
  app.get("/examples/:name{[a-z0-9-]+\\.json}", (c) => {
    const name = c.req.param("name").replace(/\.json$/, "");
    if (!EXAMPLE_NAMES.includes(name)) return c.json({ error: "not_found" }, 404);
    const catalogs = manifest(deps.config).interfaces.a2ui.catalogs.map((x) => `${x.id}@${x.minVersion}`);
    if (name === "chat-help") return c.json({ name, description: "Help reply.", catalogs, messages: textSurface("chat-example", HELP) });
    const seller = name.endsWith("seller");
    // Example rows are fixed illustrative numbers in each persona's shape; live replies get prices from sales.quote.
    const rows = [200, 350, 500].map((tb) => seller
      ? { capacityTb: tb, termMonths: 36, listMonthly: tb * 14, discountPct: 30, netMonthly: tb * 9.8, netTotal: tb * 352.8, marginPct: 44 - Math.floor(tb / 100) }
      : { capacityTb: tb, termMonths: 36, partnerMonthly: tb * 9.8, partnerTotal: tb * 352.8 });
    return c.json({ name, description: `Sizing reply for "Size 350 TB for VMware, 3 years" as the ${seller ? "seller" : "partner"} persona sees it.`, persona: seller ? "seller" : "partner", catalogs,
      messages: optionsSurface({ surfaceId: "chat-example", message: "Here are three sizes around 350 TB for VMware on a 36-month term.", rows, mode: "capacity", selectedCapacity: 350, termMonths: 36, workload: "vmware" }, true) });
  });

  app.post("/a2ui", async (c) => {
    const claims = await auth(c);
    if (claims instanceof Response) return claims;
    const token = parseBearer(c.req.header("authorization"))!;
    const body = A2uiRequest.parse(await c.req.json());

    // ---- chat text ----
    if ("text" in body) {
      let intent: Intent | null = null;
      if (deps.llm) intent = await deps.llm(body.text).catch(() => null);
      intent ??= parseIntent(body.text);
      const surfaceId = newSurfaceId();
      if (intent.kind === "help") return c.json({ messages: textSurface(surfaceId, HELP) });
      if (intent.kind === "compare") return c.json({ messages: await compare(token, surfaceId, snapCapacity(intent.capacityTb), intent.workload, intent.opportunityId, true) });
      const points = nearbyPoints(intent.capacityTb);
      const termMonths = intent.termMonths;
      const rows = await deps.quotes.pricePreview(token, points.map((capacityTb) => ({ capacityTb, termMonths })));
      const snapped = snapCapacity(intent.capacityTb);
      const note = snapped !== intent.capacityTb ? ` The closest standard size to ${intent.capacityTb} TB is ${snapped} TB.` : "";
      return c.json({ messages: optionsSurface({ surfaceId, rows, mode: "capacity", selectedCapacity: snapped, termMonths, workload: intent.workload, opportunityId: intent.opportunityId,
        message: `Here are three sizes around ${snapped} TB for ${workloadLabel(intent.workload)} on a ${termMonths}-month term.${note}` }, true) });
    }

    // ---- actions ----
    const { name, context, surfaceId } = body.action;
    if (!(name in AGENT_ACTIONS)) return c.json({ error: "unknown_action", message: `Unknown action ${name}` }, 400);
    const workload = typeof context.workload === "string" ? context.workload : "vmware";
    const opportunityId = typeof context.opportunityId === "string" && /^006-[A-Z0-9]{4}$/.test(context.opportunityId) ? context.opportunityId : undefined;
    switch (name) {
      case "agent.chat":
        return c.json({ messages: textSurface(newSurfaceId(), HELP) });
      case "agent.selectOption":
        return c.json({ messages: [{ version: "1.0", updateDataModel: { surfaceId, path: "/selectedCapacity", value: String(Capacity.parse(context.capacityTb)) } }] });
      case "agent.compareTerms":
        return c.json({ messages: await compare(token, surfaceId, Capacity.parse(context.capacityTb), workload, opportunityId, false) });
      case "agent.createQuote": {
        const capacityTb = Capacity.parse(context.capacityTb), termMonths = Term.parse(context.termMonths);
        const created = await deps.quotes.createQuote(token, { opportunityId: opportunityId ?? DEFAULT_OPPORTUNITY, capacityTb, termMonths, workload });
        return c.json({ messages: createdSurface(newSurfaceId(), created.quote.id, capacityTb, termMonths), outcomes: [{ type: "quote.created", quoteId: created.quote.id, caller: created.caller }] });
      }
    }
    return c.json({ error: "unknown_action" }, 400);
  });

  async function compare(token: string, surfaceId: string, capacityTb: number, workload: string, opportunityId: string | undefined, create: boolean) {
    const rows = await deps.quotes.pricePreview(token, TERMS_MONTHS.map((termMonths) => ({ capacityTb, termMonths })));
    return optionsSurface({ surfaceId, rows, mode: "term", selectedCapacity: capacityTb, termMonths: 36, workload, opportunityId,
      message: `Here is ${capacityTb} TB for ${workloadLabel(workload)} at 12, 36 and 60 months. Longer terms lower the monthly rate.` }, create);
  }

  app.notFound((c) => c.json({ error: "not_found" }, 404));
  return app;
}
