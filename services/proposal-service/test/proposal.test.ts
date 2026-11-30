import { describe, it, expect } from "vitest";
import { verifyToken } from "@everpure/auth";
import { createApp } from "../src/app.js";
import { createApp as createTco } from "../../tco-service/src/app.js";
import { setup as quoteSetup, ISS } from "../../quote-service/test/helpers.js";
import { UpstreamError, type Upstreams } from "../src/clients.js";

async function setup() {
  const q = await quoteSetup();
  const jwks = async () => new Response(JSON.stringify({ keys: [q.key.publicJwk] }));
  const tcoApp = createTco({
    verify: (r, s) => verifyToken(r, { issuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, audience: "sales.tco", requiredScope: s, fetcher: jwks }),
    quotes: { async get(token, id) { const r = await q.app.request(`/quotes/${id}`, { headers: { authorization: `Bearer ${token}` } }); if (!r.ok) throw new UpstreamError(r.status, "x"); return (await r.json()) as never; } },
    config: { serviceId: "sales.tco", publicUrl: "https://sales-tco.test", tokenIssuer: ISS },
  });
  // The proposal service's own client: persona customer, read scopes, audiences quote and TCO.
  const own = await q.tokenFor("customer", ["quote:read", "tco:read"], ["sales.quote", "sales.tco"]);
  const get = async (token: string, id: string) => {
    const r = await q.app.request(`/quotes/${id}`, { headers: { authorization: `Bearer ${token}` } });
    if (!r.ok) throw new UpstreamError(r.status, String(r.status));
    return r.json();
  };
  const upstreams: Upstreams = {
    async checkAccess(token, id) { await get(token, id); },
    async customerQuote(id) { return (await get(own, id)) as never; },
    async customerTco(id) {
      const r = await tcoApp.request("/a2ui", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${own}` }, body: JSON.stringify({ version: "1.0", action: { name: "tco.open", surfaceId: `tco-${id}`, sourceComponentId: "p", timestamp: new Date().toISOString(), context: { quoteId: id } } }) });
      return (await r.json()) as never;
    },
  };
  const app = createApp({
    verify: (r, s) => verifyToken(r, { issuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, audience: "sales.proposal", requiredScope: s, fetcher: jwks }),
    upstreams,
    config: { serviceId: "sales.proposal", publicUrl: "https://sales-proposal.test", tokenIssuer: ISS },
  });
  const tok = (persona: "seller" | "partner", scopes = ["quote:read", "proposal:read", "proposal:write"]) => q.tokenFor(persona, scopes, ["sales.quote", "sales.proposal"]);
  const act = (name: string, context: Record<string, unknown>) => ({ version: "1.0", action: { name, surfaceId: "quote-Q-1042", sourceComponentId: "x", timestamp: new Date().toISOString(), context } });
  const post = (body: unknown, token?: string) => app.request("/a2ui", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { app, q, tok, act, post };
}

describe("proposal /a2ui", () => {
  it("needs a token with the right scope", async () => {
    const t = await setup();
    expect((await t.post(t.act("proposal.create", { quoteId: "Q-1042" }))).status).toBe(401);
    expect((await t.post(t.act("proposal.create", { quoteId: "Q-1042" }), await t.tok("seller", ["quote:read", "proposal:read"]))).status).toBe(403);
  });

  it("proposal.create reports an outcome and never navigates", async () => {
    const t = await setup();
    const b = await (await t.post(t.act("proposal.create", { quoteId: "Q-1042" }), await t.tok("partner"))).json();
    expect(b).toEqual({ messages: [], outcomes: [{ type: "proposal.created", quoteId: "Q-1042" }] });
  });

  it("refuses callers who can't read the quote", async () => {
    const t = await setup();
    const noQuoteAccess = await t.q.tokenFor("partner", ["proposal:read"], ["sales.proposal"]);
    expect((await t.post(t.act("proposal.open", { quoteId: "Q-1042" }), noQuoteAccess)).status).toBe(403);
  });

  it("the page shows customer prices and the customer TCO only, even when a partner or seller opens it", async () => {
    const t = await setup();
    for (const who of ["partner", "seller"] as const) {
      const b = await (await t.post(t.act("proposal.open", { quoteId: "Q-1042" }), await t.tok(who))).json();
      const ids = b.messages.map((m: any) => m.createSurface?.surfaceId).filter(Boolean);
      expect(ids).toEqual(["proposal-Q-1042", "tco-Q-1042"]);
      const s = JSON.stringify(b).toLowerCase();
      for (const word of ["margin", "discount", "partner", "compare against"]) expect(s, `${who}: ${word}`).not.toContain(word);
      const data = b.messages.find((m: any) => m.updateDataModel?.surfaceId === "proposal-Q-1042").updateDataModel.value;
      // The customer price (partner price plus the partner margin), never the partner price 123,480.
      expect(data.total).toBe(135831.33);
      expect(JSON.stringify(b)).not.toContain("123480");
      expect(data.lines[0]).toEqual({ label: "List price", amount: 176400 });
    }
  });
});
