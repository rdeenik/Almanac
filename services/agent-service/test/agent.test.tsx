// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { verifyToken } from "@everpure/auth";
import { createRenderer } from "@everpure/a2ui-react";
import { CATALOG_IDS } from "@everpure/contracts";
import { createApp } from "../src/app.js";
import { parseIntent, nearbyPoints } from "../src/intent.js";
import { setup as quoteSetup, ISS } from "../../quote-service/test/helpers.js";
import type { QuoteClient } from "../src/quote-client.js";

async function setup() {
  const q = await quoteSetup();
  // In-memory quote client: the real quote service app, called with the forwarded caller token.
  const quotes: QuoteClient = {
    async pricePreview(token, points) { const r = await q.post("/price-preview", { points }, token); if (!r.ok) throw new Error(String(r.status)); return ((await r.json()) as { prices: Record<string, unknown>[] }).prices; },
    async createQuote(token, body) { const r = await q.post("/quotes", body, token); return (await r.json()) as never; },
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

describe("intent parsing (scripted)", () => {
  it("extracts capacity, workload and term", () => {
    expect(parseIntent("Size 350 TB for VMware, 3 years")).toEqual({ kind: "size", capacityTb: 350, workload: "vmware", termMonths: 36, opportunityId: undefined });
    expect(parseIntent("size 1 PB for AI training, 60 months")).toMatchObject({ capacityTb: 1000, workload: "ai", termMonths: 60 });
    expect(parseIntent("compare terms for 500 TB databases")).toMatchObject({ kind: "compare", capacityTb: 500, workload: "databases" });
    expect(parseIntent("hello")).toEqual({ kind: "help" });
    expect(nearbyPoints(350)).toEqual([200, 350, 500]);
    expect(nearbyPoints(100)).toEqual([100, 200, 350]);
  });
});

describe("agent /a2ui", () => {
  it("requires a token with agent:chat", async () => {
    const t = await setup();
    expect((await t.post({ text: "hi" })).status).toBe(401);
    expect((await t.post({ text: "hi" }, await t.q.tokenFor("seller", ["quote:read"], ["sales.agent"]))).status).toBe(403);
  });

  it("answers a sizing request with text, the sales OptionTable and two buttons, priced by the quote service", async () => {
    const t = await setup();
    const r = await (await t.post({ text: "Size 350 TB for VMware, 3 years" }, await t.tok("seller"))).json() as { messages: any[] };
    const comps = r.messages.find((m) => m.updateComponents).updateComponents.components;
    const table = comps.find((c: any) => c.id === "options");
    expect(table).toMatchObject({ component: "OptionTable", selectable: true, rowKey: "id" });
    expect(table["@catalogId"]).toBeUndefined();
    expect(comps.map((c: any) => c.action?.event?.name).filter(Boolean)).toEqual(["agent.createQuote", "agent.compareTerms"]);
    const data = r.messages.find((m) => m.updateDataModel).updateDataModel.value;
    expect(data.rows.map((x: any) => x.id)).toEqual(["200", "350", "500"]);
    expect(data.rows[1].cells).toMatchObject({ capacityTb: "350 TB", netTotal: "$123,480", marginPct: "41%" }); // same numbers as the quote flow
    expect(data.selectedCapacity).toBe("350");
  });

  it("the partner sees partner price only in chat too", async () => {
    const t = await setup();
    const s = JSON.stringify(await (await t.post({ text: "Size 350 TB for VMware, 3 years" }, await t.tok("partner"))).json()).toLowerCase();
    expect(s).not.toContain("margin");
    expect(s).not.toContain("discount");
  });

  it("creates a real quote as the calling app and offers portal.openQuote at the Quote Builder", async () => {
    const t = await setup();
    const token = await t.tok("seller");
    const action = { version: "1.0", action: { name: "agent.createQuote", surfaceId: "chat-1", sourceComponentId: "createQuote", timestamp: new Date().toISOString(), context: { capacityTb: "500", termMonths: "60", workload: "vmware" } } };
    const r = await (await t.post(action, token)).json() as { messages: any[]; outcomes: any[] };
    expect(r.outcomes[0]).toMatchObject({ type: "quote.created", quoteId: "Q-1043", caller: { sub: "app:portal.seller", persona: "seller" } });
    // A new message: a new surface, not an update of the option table's surface.
    expect(r.messages[0].createSurface.surfaceId).not.toBe("chat-1");
    expect(r.messages.some((m: any) => m.updateComponents?.surfaceId === "chat-1")).toBe(false);
    const open = r.messages[1].updateComponents.components.find((c: any) => c.id === "openQuote");
    expect(open.action.event).toEqual({ name: "portal.openQuote", context: { quoteId: "Q-1043", step: 3 } });
    const stored = await t.q.store.get("Q-1043");
    expect(stored).toMatchObject({ capacityTb: 500, termMonths: 60, step: 2, createdBy: "app:portal.seller" });
  });

  it("chat tables use compact columns: margin for sellers only", async () => {
    const t = await setup();
    const cols = async (persona: "seller" | "partner") => {
      const r = await (await t.post({ text: "Size 350 TB for VMware, 3 years" }, await t.tok(persona))).json() as { messages: any[] };
      return r.messages.flatMap((m) => m.updateComponents?.components ?? []).find((c: any) => c.component === "OptionTable").columns.map((c: any) => c.label);
    };
    expect(await cols("seller")).toEqual(["Capacity", "Net / month", "Net total", "Margin"]);
    expect(await cols("partner")).toEqual(["Capacity", "Partner price / month", "Partner price total"]);
  });

  it("answers 413 for bodies over 64 KB, and 401 without a token whatever the body", async () => {
    const t = await setup();
    expect((await t.post({ text: "x".repeat(70 * 1024) }, await t.tok("seller"))).status).toBe(413);
    expect((await t.post({ nonsense: true })).status).toBe(401);
  });

  it("chat payloads render without errors", async () => {
    const t = await setup();
    const token = await t.tok("seller");
    const errors: unknown[] = [];
    const r = createRenderer({ theme: "command-center", onError: (e) => errors.push(e) });
    for (const text of ["Size 350 TB for VMware, 3 years", "compare terms for 500 TB", "hello"]) r.process(await (await t.post({ text }, token)).json() as never);
    expect(errors).toEqual([]);
  });
});
