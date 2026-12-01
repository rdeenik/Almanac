// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { verifyToken } from "@purplestar/auth";
import { createRenderer } from "@purplestar/a2ui-react";
import { CATALOG_IDS } from "@purplestar/contracts";
import { createApp } from "../src/app.js";
import { parseIntent, matchOpportunity } from "../src/intent.js";
import { setup as quoteSetup, ISS, describeGet } from "../../quote-service/test/helpers.js";
import type { QuoteClient } from "../src/quote-client.js";

async function setup() {
  const q = await quoteSetup();
  // In-memory quote client: the real quote service app, called with the forwarded caller token.
  const quotes: QuoteClient = {
    async pricePreview(token, points) { const r = await q.post("/price-preview", { points }, token); if (!r.ok) throw new Error(String(r.status)); return ((await r.json()) as { prices: Record<string, unknown>[] }).prices; },
    async createQuote(token, body) { const r = await q.post("/quotes", body, token); if (!r.ok) throw new Error(await r.text()); return (await r.json()) as never; },
    async preview(token, fields) { const r = await q.post("/preview", fields, token); if (!r.ok) throw new Error(await r.text()); return (await r.json()) as never; },
  };
  const app = createApp({
    verify: (r, requiredScope) => verifyToken(r, { issuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, audience: "sales.agent", requiredScope, fetcher: async () => new Response(JSON.stringify({ keys: [q.key.publicJwk] })) }),
    quotes,
    config: { serviceId: "sales.agent", publicUrl: "https://sales-agent.test", tokenIssuer: ISS },
  });
  const tok = (persona: "seller" | "partner") => q.tokenFor(persona, ["quote:read", "quote:write", "agent:chat"], ["sales.quote", "sales.agent"]);
  const post = (body: unknown, token?: string) => app.request("/a2ui", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { app, q, tok, post };
}

const comps = (r: { messages: any[] }) => r.messages.flatMap((m) => m.updateComponents?.components ?? []);
const data = (r: { messages: any[] }) => r.messages.find((m) => m.updateDataModel).updateDataModel.value;
const act = (name: string, context: Record<string, unknown>) => ({ version: "1.0", action: { name, surfaceId: "chat-x", sourceComponentId: "x", timestamp: new Date().toISOString(), context } });
/** What a button would send: its context with "@path" values resolved against the reply's data model. */
function press(r: { messages: any[] }, id: string, edit: (cfg: any) => void = () => undefined) {
  const model = structuredClone(data(r));
  edit(model.cfg);
  const b = comps(r).find((c) => c.id === id);
  if (!b) throw new Error(`no button ${id}`);
  const resolve = (v: any): any => (v && typeof v === "object" && "@path" in v ? v["@path"].split("/").filter(Boolean).reduce((o: any, k: string) => o?.[k], model) : v);
  const ctx = Object.fromEntries(Object.entries(b.action.event.context).map(([k, v]) => [k, resolve(v)]));
  return act(b.action.event.name, ctx);
}

describe("intent parsing (scripted)", () => {
  it("only prefills the shared configuration", () => {
    expect(parseIntent("Size 350 TB for VMware, 3 years")).toEqual({ kind: "flow", cfg: { capacity: 350, workload: ["vmware"], term: ["36"] } });
    expect(parseIntent("size 1 PB for AI training, 60 months over fibre channel")).toEqual({ kind: "flow", cfg: { capacity: 1000, workload: ["ai"], term: ["60"], connectivity: ["FC"] } });
    expect(parseIntent("size 333 TB")).toMatchObject({ cfg: { capacity: 325 } });
    expect(parseIntent("compare terms for 500 TB databases")).toEqual({ kind: "compare", capacityTb: 500, workload: "databases" });
    expect(parseIntent("hello")).toEqual({ kind: "help" });
  });
  it("finds a named opportunity by id or account, never a guess", () => {
    expect(matchOpportunity("quote 500 TB for Contoso")?.id).toBe("006-4MT9");
    expect(matchOpportunity("on 006-2QA7 please")?.id).toBe("006-2QA7");
    expect(matchOpportunity("size 350 TB for VMware")).toBeNull();
  });
});

describe("agent /a2ui", () => {
  it("requires a token with agent:chat", async () => {
    const t = await setup();
    expect((await t.post({ text: "hi" })).status).toBe(401);
    expect((await t.post({ text: "hi" }, await t.q.tokenFor("seller", ["quote:read"], ["sales.agent"]))).status).toBe(403);
  });

  it("asks which opportunity first, with what it picked up", async () => {
    const t = await setup();
    const r = await (await t.post({ text: "Size 350 TB for VMware, 3 years" }, await t.tok("partner"))).json();
    expect(comps(r).find((c) => c.id === "msg").text).toBe("I picked up Capacity: 350 TB, Workload: VMware, Term: 36 months. **Which opportunity is this quote for?** Pick one, or name it in the chat.");
    expect(comps(r).find((c) => c.id === "pick")).toMatchObject({ component: "ChoicePicker", display: "select", value: { "@path": "/cfg/opportunityId" } });
    expect(data(r).cfg).toMatchObject({ capacity: 350, workload: ["vmware"], term: ["36"], opportunityId: [] });
    expect(comps(r).find((c) => c.id === "next").action.event).toEqual({ name: "agent.goto", context: { to: "catalog", cfg: { "@path": "/cfg" } } });
  });

  it("a named opportunity skips the question and opens the catalog step", async () => {
    const t = await setup();
    const r = await (await t.post({ text: "Size 500 TB for Contoso, 5 years" }, await t.tok("partner"))).json();
    expect(comps(r).find((c) => c.id === "msg").text).toMatch(/^Quoting on \*\*Contoso Health\*\* \(006-4MT9\)\. I picked up Capacity: 500 TB, Term: 60 months\./);
    expect(comps(r).find((c) => c.id === "products")).toMatchObject({ component: "ProductGrid", layout: "list", capacity: { "@path": "/cfg/capacity" } });
    expect(data(r).view.products.length).toBeGreaterThan(0);
  });

  it("the wizard round-trips /cfg through every step, keeps edits, and creates the configured quote", async () => {
    const t = await setup();
    const token = await t.tok("seller");
    const call = async (body: unknown) => { const res = await t.post(body, token); expect(res.status).toBe(200); return res.json(); };
    let r = await call({ text: "Size 350 TB for VMware, 3 years" });
    r = await call(press(r, "next", (cfg) => { cfg.opportunityId = ["006-4MT9"]; }));
    expect(comps(r).some((c) => c.id === "products")).toBe(true);
    r = await call(press(r, "next", (cfg) => { cfg.productId = "purpleblock-perf45"; }));
    expect(comps(r).find((c) => c.id === "msg").text).toMatch(/^\*\*Configure: product\.\*\*/);
    r = await call(press(r, "next", (cfg) => { cfg.connectivity = ["FC"]; cfg.capacity = 400; }));
    expect(comps(r).find((c) => c.id === "f_subscriptionLevel")).toMatchObject({ component: "ChoicePicker", value: { "@path": "/cfg/subscriptionLevel" } });
    expect(comps(r).find((c) => c.id === "f_subscriptionLevel").action).toBeUndefined();
    r = await call(press(r, "next", (cfg) => { cfg.supportTier = ["Premium Plus"]; cfg.term = ["60"]; }));
    r = await call(press(r, "back"));
    expect(data(r).cfg).toMatchObject({ connectivity: ["FC"], capacity: 400, supportTier: ["Premium Plus"], term: ["60"], productId: "purpleblock-perf45", opportunityId: ["006-4MT9"] });
    r = await call(press(r, "next"));
    r = await call(press(r, "next", (cfg) => { cfg.installService = "install-remote"; }));
    expect(comps(r).find((c) => c.id === "msg").text).toMatch(/^\*\*Summary for Contoso Health\*\* \(006-4MT9\): PurpleBlock \/\/Perf45\./);
    expect(data(r).view.stats.map((s: any) => s.label)).toContain("Seller Margin");
    expect(data(r).view.termRows.map((x: any) => x.id)).toEqual(["12", "36", "60"]);
    const created = await call(press(r, "create"));
    const quoteId = created.outcomes[0].quoteId;
    expect(created.outcomes[0]).toMatchObject({ type: "quote.created", caller: { sub: "app:portal.seller", persona: "seller" } });
    expect(comps(created).find((c) => c.id === "openQuote").action.event).toEqual({ name: "portal.openQuote", context: { quoteId, step: 3 } });
    expect(await t.q.store.get(quoteId)).toMatchObject({ opportunityId: "006-4MT9", productId: "purpleblock-perf45", capacityTb: 400, termMonths: 60, connectivity: "FC", supportTier: "Premium Plus", installService: "install-remote", step: 3, createdBy: "app:portal.seller" });
  });

  it("Use defaults and review jumps to the summary; no quote work before an opportunity", async () => {
    const t = await setup();
    const token = await t.tok("partner");
    const first = await (await t.post({ text: "quote for Fabrikam" }, token)).json();
    const sum = await (await t.post(press(first, "defaults"), token)).json();
    expect(data(sum).view.stats.map((s: any) => s.label)).toEqual(["List Amount", "Partner Amount", "Total HW", "Total Subscription", "Total Services"]);
    const noOpp = await (await t.post(act("agent.goto", { to: "summary", cfg: { capacity: 350 } }), token)).json();
    expect(comps(noOpp).find((c) => c.id === "msg").text).toMatch(/^Please choose an opportunity first\./);
    expect((await t.post(act("agent.goto", { to: "summary", cfg: { capacity: 351 } }), token)).status).toBe(400);
    expect((await t.post(act("agent.goto", { to: "nowhere", cfg: {} }), token)).status).toBe(400);
  });

  it("the partner never sees margin or discount, at any step", async () => {
    const t = await setup();
    const token = await t.tok("partner");
    let r = await (await t.post({ text: "Size 350 TB for Northwind" }, token)).json();
    for (let i = 0; i < 5; i++) {
      const s = JSON.stringify(r).toLowerCase();
      expect(s).not.toContain("margin");
      expect(s).not.toContain("discount");
      r = await (await t.post(press(r, comps(r).some((c) => c.id === "next") ? "next" : "create"), token)).json();
    }
    expect(JSON.stringify(await (await t.post({ text: "compare terms for 500 TB" }, token)).json()).toLowerCase()).not.toContain("margin");
  });

  it("Compare terms returns the term table with Quote this, which starts the wizard with that term", async () => {
    const t = await setup();
    const token = await t.tok("seller");
    const r = await (await t.post({ text: "Compare terms for 500 TB" }, token)).json();
    expect(comps(r).find((c) => c.id === "options")).toMatchObject({ component: "OptionTable", selectable: true, selected: { "@path": "/selectedTerm" } });
    expect(data(r).rows.map((x: any) => x.id)).toEqual(["12", "36", "60"]);
    const go = press(r, "quoteThis");
    go.action.context.term = "12";
    const w = await (await t.post(go, token)).json();
    expect(data(w).cfg).toMatchObject({ capacity: 500, term: ["12"], workload: ["vmware"] });
    expect(comps(w).some((c) => c.id === "pick")).toBe(true);
  });

  it("a 2.0 Create quote button (flat values) still works", async () => {
    const t = await setup();
    const r = await (await t.post(act("agent.createQuote", { capacityTb: "500", termMonths: "60", workload: "vmware", opportunityId: "006-4MT9" }), await t.tok("seller"))).json();
    expect(r.outcomes[0]).toMatchObject({ type: "quote.created", quoteId: "Q-1043" });
    expect(await t.q.store.get("Q-1043")).toMatchObject({ capacityTb: 500, termMonths: 60, step: 3 });
  });

  it("answers 413 for bodies over 64 KB, and 401 without a token whatever the body", async () => {
    const t = await setup();
    expect((await t.post({ text: "x".repeat(70 * 1024) }, await t.tok("seller"))).status).toBe(413);
    expect((await t.post({ nonsense: true })).status).toBe(401);
  });

  it("chat payloads and every example render without errors", async () => {
    const t = await setup();
    const token = await t.tok("seller");
    const errors: unknown[] = [];
    const r = createRenderer({ theme: "command-center", onError: (e) => errors.push(e) });
    let w = await (await t.post({ text: "Size 350 TB for Contoso" }, token)).json();
    r.process(w);
    for (let i = 0; i < 4; i++) { w = await (await t.post(press(w, "next"), token)).json(); r.process(w); }
    for (const text of ["compare terms for 500 TB", "hello"]) r.process(await (await t.post({ text }, token)).json() as never);
    expect((await t.app.request("/.well-known/service-manifest.json")).status).toBe(401);
    const m = await (await describeGet(t.app, "/.well-known/service-manifest.json", "sales.agent")).json();
    expect(m.version).toBe("2.1.0");
    for (const url of m.interfaces.a2ui.surfaces[0].examples) {
      const ex = await (await describeGet(t.app, new URL(url).pathname, "sales.agent")).json();
      r.process(ex.messages);
      if (ex.persona === "partner") expect(JSON.stringify(ex).toLowerCase()).not.toContain("margin");
    }
    expect(errors).toEqual([]);
    expect(m.interfaces.a2ui.catalogs[0].id).toBe(CATALOG_IDS.salesV2);
  });
});
