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
    const s1 = text(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), seller)).json());
    expect(s1).toContain("margin");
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
      return r.messages.find((m: { updateDataModel?: unknown }) => m.updateDataModel).updateDataModel.value.options as { id: string; cells: Record<string, string> }[];
    };
    const [pr, sr] = [await rows("partner"), await rows("seller")];
    expect(pr.map((r) => r.id)).toEqual(sr.map((r) => r.id));
    expect(pr.map((r) => r.cells.total)).toEqual(sr.map((r) => r.cells.total));
    expect(pr.map((r) => r.cells.total)).toContain("$123,480");
  });

  it("applies edits, then rejects them after submit; approves lazily after 2 seconds", async () => {
    let clock = Date.parse("2026-11-26T10:00:00Z");
    const t = await setup({ now: () => clock });
    const seller = await t.tokenFor("seller");
    const r1 = await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: 500 }), seller)).json();
    expect(JSON.stringify(r1)).toContain('"capacity":500');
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
    expect((await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: 5000 }), s)).status).toBe(400);
    expect((await t.post("/a2ui", t.action("quote.setProduct", { quoteId: "Q-1042", productId: "nope" }), s)).status).toBe(400);
    expect((await t.post("/a2ui", t.action("quote.setConfig", { quoteId: "Q-1042", field: "price", value: 1 }), s)).status).toBe(400);
    expect((await t.post("/a2ui", t.action("quote.hack", { quoteId: "Q-1042" }), s)).status).toBe(400);
    expect((await t.post("/a2ui", t.action("quote.open", { quoteId: "../etc" }), s)).status).toBe(400);
  });

  it("the power and space flag adds a StatRow panel and bumps the version", async () => {
    const off = await setup();
    const on = await setup({ powerSpace: true });
    const open = async (t: Awaited<ReturnType<typeof setup>>) => JSON.stringify(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), await t.tokenFor("partner"))).json());
    expect(await open(off)).not.toContain("StatRow");
    expect(await open(on)).toContain("StatRow");
    const m = await (await on.app.request("/.well-known/service-manifest.json")).json();
    expect(m.version).toBe("2.1.0");
    expect(m.interfaces.a2ui.catalogs).toEqual([{ id: expect.stringContaining("/a2ui/catalogs/sales/v2/catalog.json"), minVersion: "2.0" }]);
    expect((await (await on.app.request("/health")).json()).version).toBe("2.1.0");
  });
});

describe("service-to-service and public endpoints", () => {
  it("creates a quote at step 2 and records the calling app", async () => {
    const t = await setup();
    const r = await t.post("/quotes", { opportunityId: "006-3PL7", capacityTb: 350, termMonths: 36 }, await t.tokenFor("seller"));
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.quote).toMatchObject({ id: "Q-1043", step: 2, capacityTb: 350, termMonths: 36, productId: "tessarray-c70", name: "Contoso Retail: analytics tier" });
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
    expect(m).toMatchObject({ id: "sales.quote", version: "2.0.0", schemaVersion: "1" });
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

describe("quote flow on sales/v2 (2.0.0)", () => {
  const comps = (body: { messages: { updateComponents?: { components: Record<string, any>[] } }[] }) =>
    body.messages.flatMap((m) => m.updateComponents?.components ?? []);
  const data = (body: { messages: { updateDataModel?: { value: Record<string, any> } }[] }) =>
    body.messages.find((m) => m.updateDataModel)!.updateDataModel!.value;
  const open = async (t: Awaited<ReturnType<typeof setup>>, step: number, tok: string) => (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step }), tok)).json();

  it("opens on sales/v2 with breadcrumbs, header, status Badge, Stepper and ActionBar", async () => {
    const t = await setup();
    const body = await open(t, 0, await t.tokenFor("partner"));
    expect(body.messages[0].createSurface.catalogId).toMatch(/\/a2ui\/catalogs\/sales\/v2\/catalog\.json$/);
    const c = comps(body);
    expect(c.find((x) => x.id === "root")!.children).toEqual(["crumbs", "headRow", "stepper", "tabs", "bar"]);
    expect(c.find((x) => x.id === "status")).toMatchObject({ component: "Badge", tone: "neutral" });
    expect(c.find((x) => x.id === "stepper")!.steps.map((s: { label: string }) => s.label)).toEqual(["Catalog", "Configure", "Quote Builder"]);
    expect(data(body).view).toMatchObject({ heading: "## Northwind Health: VMware refresh", subline: "Quote Q-1042 · Opp 006-8KX2 · Northwind Health", status: "Draft" });
    expect(c.find((x) => x.id === "crumbs")!.items[0].action.event.name).toBe("portal.openOpportunities");
  });

  it("step 1 is the product catalog; picking a product sets it and keeps capacity in range", async () => {
    const t = await setup();
    const seller = await t.tokenFor("seller");
    const body = await open(t, 0, seller);
    expect(comps(body).find((x) => x.id === "catalog")).toMatchObject({ component: "ProductGrid", action: { event: { name: "quote.setProduct" } } });
    expect(data(body).products.map((p: { id: string }) => p.id)).toEqual(["tessarray-c70", "tessarray-x50", "tessblade-s200"]);
    const picked = data(await (await t.post("/a2ui", t.action("quote.setProduct", { quoteId: "Q-1042", productId: "tessblade-s200" }), seller)).json());
    expect(picked.sel).toBe("tessblade-s200");
    expect((await t.store.get("Q-1042"))!.productId).toBe("tessblade-s200");
  });

  it("step 2 configures the quote: name, connectivity, DC power, capacity slider and term", async () => {
    const t = await setup();
    const seller = await t.tokenFor("seller");
    const c = comps(await open(t, 1, seller));
    expect(c.find((x) => x.id === "capacity")).toMatchObject({ component: "Slider", min: 100, max: 4200, step: 25, unit: "TB" });
    expect(c.find((x) => x.id === "product")).toMatchObject({ component: "ProductHeader", name: "TessArray", tag: "//C70-R4" });
    for (const [field, value] of [["name", "Northwind refresh"], ["connectivity", ["FC"]], ["dcPower", true]] as const)
      expect((await t.post("/a2ui", t.action("quote.setConfig", { quoteId: "Q-1042", field, value }), seller)).status).toBe(200);
    const q = (await t.store.get("Q-1042"))!;
    expect([q.name, q.connectivity, q.dcPower]).toEqual(["Northwind refresh", "FC", true]);
    const slid = data(await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: 425 }), seller)).json());
    expect(slid.form.capacity).toBe(425);
  });

  it("step 3 builds the quote: BOM, capacity options wired to the quote, price summary and Submit", async () => {
    const t = await setup();
    const writer = await t.tokenFor("partner"), reader = await t.tokenFor("customer", ["quote:read"]);
    const w = await open(t, 2, writer);
    const cw = comps(w);
    expect(cw.find((x) => x.id === "options")).toMatchObject({ component: "OptionTable", selectable: true, selected: { "@path": "/current" }, action: { event: { name: "quote.setCapacity" } } });
    expect(cw.find((x) => x.id === "bom")!.component).toBe("DataTable");
    expect(data(w).rows[0]).toMatchObject({ kind: "group", cells: { sku: "Appliance 1 · TessArray //C70-R4" } });
    expect(data(w).rows[1]).toMatchObject({ kind: "sub", cells: { sku: "TA-C70R4-CTO", total: "$123,480.00" } });
    expect(data(w).total).toBe(123480);
    const bar = cw.find((x) => x.id === "bar")!.actions.map((a: { id: string }) => a.id);
    expect(bar).toEqual(["exit", "back", "export", "submit"]);
    const r = comps(await open(t, 2, reader));
    expect(r.find((x) => x.id === "options")!.selectable).toBe(false);
    expect(r.find((x) => x.id === "options")!.action).toBeUndefined();
    expect(r.find((x) => x.id === "bar")!.actions.map((a: { id: string }) => a.id)).not.toContain("submit");
    const picked = await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: "500" }), writer);
    expect(data(await picked.json()).current).toBe("500");
    expect((await t.store.get("Q-1042"))!.capacityTb).toBe(500);
  });

  it("an edit after opening at a step re-renders on that step, not the stored one", async () => {
    const t = await setup();
    const writer = await t.tokenFor("seller");
    await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 2 }), writer);
    const after = await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: "500" }), writer)).json();
    expect(data(after).view.step).toBe(2);
    expect(comps(after).some((c) => c.id === "options")).toBe(true);
    // A reader opening at a step changes nothing.
    await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 1 }), await t.tokenFor("customer", ["quote:read"]));
    expect((await t.store.get("Q-1042"))!.step).toBe(2);
  });

  it("readers get disabled inputs and no edit actions", async () => {
    const t = await setup();
    const c = comps(await open(t, 1, await t.tokenFor("customer", ["quote:read"])));
    for (const id of ["name", "workload", "connectivity", "capacity", "dc", "term"]) {
      expect(c.find((x) => x.id === id)!.disabled, id).toBe(true);
      expect(c.find((x) => x.id === id)!.action, id).toBeUndefined();
    }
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
