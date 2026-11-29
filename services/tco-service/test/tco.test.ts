import { describe, it, expect } from "vitest";
import { verifyToken } from "@everpure/auth";
import { createApp } from "../src/app.js";
import { tco } from "../src/tco.js";
import { setup as quoteSetup, ISS } from "../../quote-service/test/helpers.js";
import type { QuoteReader } from "../src/quote-client.js";
import { UpstreamError } from "../src/quote-client.js";

async function setup() {
  const q = await quoteSetup();
  // In-memory reader: the real quote service app, called with the forwarded caller token.
  const quotes: QuoteReader = {
    async get(token, id) {
      const r = await q.app.request(`/quotes/${id}`, { headers: { authorization: `Bearer ${token}` } });
      if (!r.ok) throw new UpstreamError(r.status, String(r.status));
      return (await r.json()) as never;
    },
  };
  const app = createApp({
    verify: (r, requiredScope) => verifyToken(r, { issuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, audience: "sales.tco", requiredScope, fetcher: async () => new Response(JSON.stringify({ keys: [q.key.publicJwk] })) }),
    quotes,
    config: { serviceId: "sales.tco", publicUrl: "https://sales-tco.test", tokenIssuer: ISS },
  });
  const tok = (persona: "seller" | "partner" | "customer", scopes = ["quote:read", "tco:read"]) => q.tokenFor(persona, scopes, ["sales.quote", "sales.tco"]);
  const act = (name: string, context: Record<string, unknown>) => ({ version: "1.0", action: { name, surfaceId: "tco-Q-1042", sourceComponentId: "x", timestamp: new Date().toISOString(), context } });
  const post = (body: unknown, token?: string) => app.request("/a2ui", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { app, q, tok, act, post };
}
const comps = (b: any) => b.messages.flatMap((m: any) => m.updateComponents?.components ?? []);
const data = (b: any) => b.messages.find((m: any) => m.updateDataModel).updateDataModel.value;

describe("TCO rules (illustrative)", () => {
  it("costs five years for both sides and reports the saving", () => {
    const t = tco(350, 36, 123480, "Generic legacy array");
    expect(t.rows[0].ours).toBe(205800);
    expect(t.saving).toBe(t.theirs - t.ours);
    expect(t.saving).toBeGreaterThan(0);
  });
});

describe("tco /a2ui", () => {
  it("needs a token with tco:read; no CORS", async () => {
    const t = await setup();
    expect((await t.post(t.act("tco.open", { quoteId: "Q-1042" }))).status).toBe(401);
    expect((await t.post(t.act("tco.open", { quoteId: "Q-1042" }), await t.tok("seller", ["quote:read"]))).status).toBe(403);
    expect((await t.post(t.act("tco.open", { quoteId: "Q-1042" }))).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("opens a sales/v2 TCO surface using the caller's own price; sellers get the competitor picker", async () => {
    const t = await setup();
    const res = await t.post(t.act("tco.open", { quoteId: "Q-1042" }), await t.tok("seller"));
    const b = await res.json();
    expect(res.status, JSON.stringify(b)).toBe(200);
    expect(b.messages[0].createSurface).toMatchObject({ surfaceId: "tco-Q-1042", catalogId: expect.stringContaining("/sales/v2/") });
    expect(comps(b).map((c: any) => c.id)).toEqual(["root", "picker", "vendor", "model", "figures", "table", "note"]);
    expect(data(b).tco.rows[0].cells).toMatchObject({ item: "Acquisition and subscription", ours: "$205,800" });
  });

  it("customers get the default comparison without the picker, and can't change it", async () => {
    const t = await setup();
    const b = await (await t.post(t.act("tco.open", { quoteId: "Q-1042" }), await t.tok("customer"))).json();
    expect(comps(b).some((c: any) => c.id === "vendor")).toBe(false);
    expect((await t.post(t.act("tco.setCompetitor", { quoteId: "Q-1042", vendor: "Vendor B", model: "Midrange M400" }), await t.tok("customer"))).status).toBe(403);
  });

  it("switching vendor resets the model; unknown vendors are refused", async () => {
    const t = await setup();
    const s = await t.tok("partner");
    const b = await (await t.post(t.act("tco.setCompetitor", { quoteId: "Q-1042", vendor: ["Vendor B"], model: ["Generic legacy array"] }), s)).json();
    expect(data(b).tco.model).toEqual(["Midrange M400"]);
    expect(b.messages.some((m: any) => m.createSurface)).toBe(false);
    expect((await t.post(t.act("tco.setCompetitor", { quoteId: "Q-1042", vendor: "Acme", model: "x" }), s)).status).toBe(400);
  });

  it("a partner's comparison uses the partner price and never mentions margin or discount", async () => {
    const t = await setup();
    const s = JSON.stringify(await (await t.post(t.act("tco.open", { quoteId: "Q-1042" }), await t.tok("partner"))).json()).toLowerCase();
    expect(s).not.toContain("margin");
    expect(s).not.toContain("discount");
  });

  it("serves manifest, health and examples without a token", async () => {
    const t = await setup();
    const m = await (await t.app.request("/.well-known/service-manifest.json")).json();
    expect(m).toMatchObject({ id: "sales.tco", version: "1.0.0" });
    for (const url of m.interfaces.a2ui.surfaces[0].examples) expect((await t.app.request(new URL(url).pathname)).status).toBe(200);
  });
});
