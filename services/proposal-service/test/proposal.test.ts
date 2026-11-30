import { describe, it, expect } from "vitest";
import { verifyToken } from "@purplestar/auth";
import { createApp } from "../src/app.js";
import { createApp as createTco } from "../../tco-service/src/app.js";
import { setup as quoteSetup, ISS } from "../../quote-service/test/helpers.js";
import { UpstreamError, tcoBody, type Upstreams } from "../src/clients.js";
import { verifyShareToken } from "@purplestar/auth";

const SHARE = { portalUrl: "https://proposal-portal.test", secret: "test-share-secret-0123456789abcdef" };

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
    async customerTcoParts(cq) {
      const r = await tcoApp.request("/elements", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${own}` }, body: JSON.stringify(tcoBody(cq)) });
      if (!r.ok) throw new UpstreamError(r.status, await r.text());
      return (await r.json()) as never;
    },
    async setProposalUrl(token, id, url) {
      const r = await q.post(`/quotes/${id}/proposal`, { url }, token);
      if (!r.ok) throw new UpstreamError(r.status, String(r.status));
    },
  };
  const app = createApp({
    verify: (r, s) => verifyToken(r, { issuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, audience: "sales.proposal", requiredScope: s, fetcher: jwks }),
    upstreams,
    config: { serviceId: "sales.proposal", publicUrl: "https://sales-proposal.test", tokenIssuer: ISS },
    share: SHARE,
  });
  const tok = (persona: "seller" | "partner", scopes = ["quote:read", "quote:write", "proposal:read", "proposal:write"]) => q.tokenFor(persona, scopes, ["sales.quote", "sales.proposal"]);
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

  it("proposal.create signs a 30-day link, stores it with the caller's token and extends the proposal box; it never navigates", async () => {
    const t = await setup();
    const b = await (await t.post(t.act("proposal.create", { quoteId: "Q-1042" }), await t.tok("partner"))).json();
    const url = new URL(b.outcomes[0].url);
    expect(b.outcomes).toEqual([{ type: "proposal.created", quoteId: "Q-1042", url: url.href }]);
    expect(url.origin + url.pathname).toBe("https://proposal-portal.test/proposals/Q-1042");
    expect(await verifyShareToken(SHARE.secret, "proposal", "Q-1042", url.searchParams.get("t"))).toBe(true);
    expect(await verifyShareToken(SHARE.secret, "proposal", "Q-1043", url.searchParams.get("t"))).toBe(false);
    const comps = b.messages[0].updateComponents;
    expect(comps.surfaceId).toBe("quote-Q-1042");
    expect(comps.components.find((c: any) => c.id === "proposalBtn").action.event).toEqual({ name: "portal.openUrl", context: { url: url.href } });
    expect((await t.q.store.get("Q-1042"))!.proposalUrl).toBe(url.href);
    // The quote surface now offers Open proposal everywhere.
    const quote = await (await t.q.post("/a2ui", t.q.action("quote.open", { quoteId: "Q-1042", step: 3 }), await t.q.tokenFor("seller"))).json();
    expect(JSON.stringify(quote)).toContain('"name":"portal.openUrl"');
    // Without quote:write the caller can't attach a proposal.
    const r = await t.post(t.act("proposal.create", { quoteId: "Q-1042" }), await t.tok("seller", ["quote:read", "proposal:write"]));
    expect(r.status).toBe(403);
  });

  it("the portal data endpoint is for the customer persona only and holds customer prices only", async () => {
    const t = await setup();
    const get = async (token?: string) => t.app.request("/proposals/Q-1042/data", { headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect((await get()).status).toBe(401);
    expect((await get(await t.tok("seller"))).status).toBe(403);
    const portal = await t.q.tokenFor("customer", ["proposal:read"], ["sales.proposal"]);
    const res = await get(portal);
    expect(res.status).toBe(200);
    const d = await res.json();
    expect(d.quote).toMatchObject({ id: "Q-1042", account: "Northwind Logistics", capacityTb: 350, termMonths: 36, workloadLabel: "VMware" });
    expect(d.customer.total).toBe(135831.33);
    expect(d.tco.chart).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(d.tco.rows.length).toBeGreaterThan(3);
    const s = JSON.stringify(d).toLowerCase();
    for (const word of ["margin", "discount", "partner", "123,480", "123480"]) expect(s, word).not.toContain(word);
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
