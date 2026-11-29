import { describe, it, expect } from "vitest";
import { setup, allKeys, text } from "./helpers.js";
import { price, priceForPersona } from "../src/pricing.js";

describe("pricing (illustrative)", () => {
  it("applies the rate card, volume break, net factor and margin", () => {
    expect(price(350, 36)).toMatchObject({ listMonthly: 4900, listTotal: 176400, netTotal: 123480, volumeBreakPct: 0, discountPct: 30, marginPct: 41 });
    expect(price(500, 12)).toMatchObject({ listMonthly: 7200, volumeBreakPct: 10, marginPct: 39 });
    expect(price(1000, 60).marginPct).toBe(34);
    expect(price(1600, 60).marginPct).toBe(30);
  });
  it("persona views never include fields the persona can't see", () => {
    const p = price(350, 36);
    expect(Object.keys(priceForPersona(p, "partner"))).toEqual(["capacityTb", "termMonths", "partnerMonthly", "partnerTotal"]);
    expect(Object.keys(priceForPersona(p, "customer"))).not.toContain("marginPct");
    expect(Object.keys(priceForPersona(p, "customer"))).not.toContain("discountPct");
  });
});

describe("POST /a2ui", () => {
  it("401 without a token, 401 with a wrong-audience token, 403 without the scope", async () => {
    const t = await setup();
    expect((await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042" }))).status).toBe(401);
    expect((await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042" }), await t.tokenFor("partner", ["quote:read"], ["sales.agent"]))).status).toBe(401);
    expect((await t.post("/a2ui", t.action("quote.setTerm", { quoteId: "Q-1042", termMonths: ["12"] }), await t.tokenFor("customer", ["quote:read"]))).status).toBe(403);
    const r = await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042" }));
    expect(r.headers.get("www-authenticate")).toContain("Bearer");
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("partner payloads contain no margin or discount fields at any step; seller payloads do", async () => {
    const t = await setup();
    const partner = await t.tokenFor("partner"), seller = await t.tokenFor("seller");
    for (const step of [0, 1, 2]) {
      const p = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step }), partner)).json();
      const keys = allKeys(p);
      for (const k of ["marginPct", "discountPct", "listTotal", "listMonthly", "netTotal"]) expect(keys.has(k), `partner step ${step} ${k}`).toBe(false);
      expect(text(p)).not.toContain("margin");
      expect(text(p)).not.toContain("discount");
    }
    const s1 = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), seller)).json();
    expect(allKeys(s1).has("marginPct")).toBe(true);
    const s2 = text(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 2 }), seller)).json());
    expect(s2).toContain("margin");
    expect(s2).toContain("discount");
  });

  it("customer sees list and net only", async () => {
    const t = await setup();
    const c = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 2 }), await t.tokenFor("customer", ["quote:read"]))).json();
    const s = text(c);
    expect(s).toContain("list price");
    expect(s).toContain("net price");
    expect(s).not.toContain("margin");
    expect(s).not.toContain("discount");
    expect(s).not.toContain("partner");
  });

  it("a forged persona header changes nothing", async () => {
    const t = await setup();
    const partner = await t.tokenFor("partner");
    const forged = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), partner, { "X-Demo-Persona": "seller", "X-Persona": "seller" })).json();
    const plain = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), partner)).json();
    expect(forged).toEqual(plain);
    expect(allKeys(forged).has("marginPct")).toBe(false);
  });

  it("same quote, same quantities and prices for partner and seller", async () => {
    const t = await setup();
    const rows = async (p: "partner" | "seller") => {
      const r = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), await t.tokenFor(p))).json();
      return r.messages.find((m: { updateDataModel?: unknown }) => m.updateDataModel).updateDataModel.value.optionRows;
    };
    const [pr, sr] = [await rows("partner"), await rows("seller")];
    expect(pr.map((r: { capacityTb: number }) => r.capacityTb)).toEqual(sr.map((r: { capacityTb: number }) => r.capacityTb));
    expect(pr.map((r: { partnerTotal: number }) => r.partnerTotal)).toEqual(sr.map((r: { netTotal: number }) => r.netTotal));
  });

  it("applies edits, then rejects them after submit; approves lazily after 2 seconds", async () => {
    let clock = Date.parse("2026-11-26T10:00:00Z");
    const t = await setup({ now: () => clock });
    const seller = await t.tokenFor("seller");
    const r1 = await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: ["500"] }), seller)).json();
    expect(JSON.stringify(r1)).toContain('"capacity":["500"]');
    const sub = await (await t.post("/a2ui", t.action("quote.submit", { quoteId: "Q-1042" }), seller)).json();
    expect(sub.outcomes).toEqual([{ type: "quote.submitted", quoteId: "Q-1042" }]);
    const locked = await t.post("/a2ui", t.action("quote.setTerm", { quoteId: "Q-1042", termMonths: ["12"] }), seller);
    expect(locked.status).toBe(409);
    expect(await locked.json()).toMatchObject({ error: "quote_locked" });
    expect((await t.store.get("Q-1042"))!.status).toBe("pending");
    clock += 2500;
    await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042" }), seller);
    expect((await t.store.get("Q-1042"))!.status).toBe("approved");
  });

  it("rejects invalid input and unknown actions", async () => {
    const t = await setup();
    const s = await t.tokenFor("seller");
    expect((await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: ["123"] }), s)).status).toBe(400);
    expect((await t.post("/a2ui", t.action("quote.hack", { quoteId: "Q-1042" }), s)).status).toBe(400);
    expect((await t.post("/a2ui", t.action("quote.open", { quoteId: "../etc" }), s)).status).toBe(400);
  });

  it("the power and space flag adds StatRows and bumps the version and catalog requirement", async () => {
    const off = await setup();
    const on = await setup({ powerSpace: true });
    const open = async (t: Awaited<ReturnType<typeof setup>>) => JSON.stringify(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), await t.tokenFor("partner"))).json());
    expect(await open(off)).not.toContain("StatRow");
    expect(await open(on)).toContain("StatRow");
    const m = await (await on.app.request("/.well-known/service-manifest.json")).json();
    expect(m.version).toBe("1.2.0");
    expect(m.interfaces.a2ui.catalogs[1].minVersion).toBe("1.2");
    expect((await (await on.app.request("/health")).json()).version).toBe("1.2.0");
  });
});

describe("service-to-service and public endpoints", () => {
  it("creates a quote at step 2 and records the calling app", async () => {
    const t = await setup();
    const r = await t.post("/quotes", { opportunityId: "006-3PL7", capacityTb: 350, termMonths: 36 }, await t.tokenFor("seller"));
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.quote).toMatchObject({ id: "Q-1043", step: 1, capacityTb: 350, termMonths: 36 });
    expect(body.outcomes).toEqual([{ type: "quote.created", quoteId: "Q-1043" }]);
    expect((await t.store.get("Q-1043"))!.createdBy).toBe("app:portal.seller");
  });
  it("price preview is persona-filtered", async () => {
    const t = await setup();
    const p = await (await t.post("/price-preview", { points: [{ capacityTb: 350, termMonths: 36 }] }, await t.tokenFor("partner", ["quote:read"]))).json();
    expect(p.prices[0]).toEqual({ capacityTb: 350, termMonths: 36, partnerMonthly: 3430, partnerTotal: 123480 });
  });
  it("reset needs demo:reset", async () => {
    const t = await setup();
    expect((await t.post("/reset", {}, await t.tokenFor("seller"))).status).toBe(403);
    expect((await t.post("/reset", {}, await t.tokenFor("seller", ["quote:write", "demo:reset"]))).status).toBe(200);
  });
  it("serves manifest, health, OpenAPI and examples without a token", async () => {
    const t = await setup();
    const m = await (await t.app.request("/.well-known/service-manifest.json")).json();
    expect(m).toMatchObject({ id: "sales.quote", version: "1.1.0", schemaVersion: "1" });
    expect((await t.app.request("/openapi.json")).status).toBe(200);
    for (const url of m.interfaces.a2ui.surfaces[0].examples) {
      const ex = await (await t.app.request(new URL(url).pathname)).json();
      expect(ex.messages.length).toBeGreaterThan(0);
      if (ex.persona !== "seller") expect(text(ex)).not.toContain("margin");
    }
  });
});

describe("read-only callers", () => {
  it("a caller with only quote:read can open and move through steps, sees no edit controls, and changes nothing", async () => {
    const { tokenFor, action, post, store } = await setup();
    const reader = await tokenFor("customer", ["quote:read"]);
    const open = await post("/a2ui", action("quote.open", { quoteId: "Q-1042", step: 2 }), reader);
    expect(open.status).toBe(200);
    const body = JSON.stringify(await open.json());
    expect(body).not.toContain("quote.submit");
    const before = (await store.get("Q-1042"))!.step;
    const back = await post("/a2ui", action("quote.prevStep", { quoteId: "Q-1042", fromStep: 2 }), reader);
    expect(back.status).toBe(200);
    const backBody = JSON.stringify(await back.json());
    expect(backBody).not.toContain("quote.setTerm");
    expect((await store.get("Q-1042"))!.step).toBe(before);
    const edit = await post("/a2ui", action("quote.setTerm", { quoteId: "Q-1042", termMonths: 60 }), reader);
    expect(edit.status).toBe(403);
  });
});

describe("quote builder visuals and wiring (1.1.0)", () => {
  const comps = (body: { messages: { updateComponents?: { components: Record<string, unknown>[] } }[] }) =>
    body.messages.flatMap((m) => m.updateComponents?.components ?? []);
  const data = (body: { messages: { updateDataModel?: { value: Record<string, any> } }[] }) =>
    body.messages.find((m) => m.updateDataModel)!.updateDataModel!.value;

  it("the header names the opportunity, shows the quote and opportunity IDs, and the status as a Badge", async () => {
    const t = await setup();
    const body = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042" }), await t.tokenFor("partner"))).json();
    expect(data(body).quote.title).toBe("## Northwind Health: VMware refresh");
    expect(data(body).quote.subline).toBe("Quote Q-1042 · Opp 006-8KX2");
    expect(comps(body).find((c) => c.id === "status")).toMatchObject({ component: "Badge", tone: "neutral" });
  });

  it("step 1 shows a persona-filtered live price that changes with capacity", async () => {
    const t = await setup();
    const seller = await t.tokenFor("seller"), partner = await t.tokenFor("partner");
    const labels = async (tok: string) => (data(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 0 }), tok)).json()).quickSummary as { label: string }[]).map((l) => l.label);
    expect(await labels(seller)).toEqual(["List total", "Discount", "Margin", "Net price"]);
    expect(await labels(partner)).toEqual(["List total", "Partner price"]);
    const before = data(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 0 }), partner)).json()).quickSummary;
    const after = data(await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: ["500"] }), partner)).json()).quickSummary;
    expect(after[1].value).not.toBe(before[1].value);
  });

  it("picking a row in the step 2 option table sets the quote's capacity; readers get a plain table", async () => {
    const t = await setup();
    const writer = await t.tokenFor("partner"), reader = await t.tokenFor("customer", ["quote:read"]);
    const table = async (tok: string) => comps(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), tok)).json()).find((c) => c.id === "table")!;
    const w = await table(writer);
    expect(w).toMatchObject({ selectable: true, currentLabel: "On quote", action: { event: { name: "quote.setCapacity" } } });
    const r = await table(reader);
    expect(r.selectable).toBe(false);
    expect(r.action).toBeUndefined();
    const picked = await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: "500" }), writer);
    expect(data(await picked.json()).selectedOption).toBe("500");
    expect((await t.store.get("Q-1042"))!.capacityTb).toBe(500);
  });

  it("an edit after opening at a step re-renders on that step, not the stored one", async () => {
    const t = await setup();
    const writer = await t.tokenFor("seller");
    await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), writer);
    const after = await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: "500" }), writer)).json();
    expect(data(after).ui.step).toBe(1);
    expect(comps(after).some((c) => c.id === "table")).toBe(true);
    // A reader opening at a step changes nothing.
    await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 2 }), await t.tokenFor("customer", ["quote:read"]));
    expect((await t.store.get("Q-1042"))!.step).toBe(1);
  });

  it("an unauthenticated caller gets 401 even with an invalid body", async () => {
    const t = await setup();
    expect((await t.post("/a2ui", { nonsense: true })).status).toBe(401);
    expect((await t.post("/a2ui", "not json at all")).status).toBe(401);
  });

  it("GET /quotes lists an opportunity's quotes, persona-filtered, with quote:read", async () => {
    const t = await setup();
    const seller = await t.tokenFor("seller"), partner = await t.tokenFor("partner");
    const created = await t.post("/quotes", { opportunityId: "006-3PL7", capacityTb: 350, termMonths: 36 }, seller);
    const id = (await created.json()).quote.id;
    const list = async (opp: string, tok?: string) => t.app.request(`/quotes?opportunityId=${opp}`, { headers: tok ? { authorization: `Bearer ${tok}` } : {} });
    expect((await list("006-3PL7")).status).toBe(401);
    const body = await (await list("006-3PL7", partner)).json();
    expect(body.quotes.map((q: { id: string }) => q.id)).toEqual([id]);
    expect(allKeys(body).has("marginPct")).toBe(false);
    const seeded = await (await list("006-8KX2", partner)).json();
    expect(seeded.quotes.map((q: { id: string }) => q.id)).toEqual(["Q-1042"]);
    expect((await list("not-an-id", partner)).status).toBe(400);
  });
});

describe("request size", () => {
  it("answers 413 for bodies over 64 KB before parsing, with or without a token", async () => {
    const t = await setup();
    const big = t.action("quote.open", { quoteId: "Q-1042", pad: "x".repeat(70 * 1024) });
    expect((await t.post("/a2ui", big)).status).toBe(413);
    expect((await t.post("/a2ui", big, await t.tokenFor("seller"))).status).toBe(413);
    expect((await t.post("/quotes", { opportunityId: "006-3PL7", capacityTb: 350, termMonths: 36, pad: "x".repeat(70 * 1024) }, await t.tokenFor("seller"))).status).toBe(413);
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify(big))); c.close(); } });
    const r = await t.app.request("/a2ui", { method: "POST", body: stream, headers: { "content-type": "application/json", authorization: `Bearer ${await t.tokenFor("seller")}` }, duplex: "half" } as RequestInit);
    expect(r.status).toBe(413);
  });
});
