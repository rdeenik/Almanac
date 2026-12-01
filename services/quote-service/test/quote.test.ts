import { describe, it, expect } from "vitest";
import { setup, allKeys, text } from "./helpers.js";

const comps = (body: { messages: { updateComponents?: { components: Record<string, any>[] } }[] }) =>
  body.messages.flatMap((m) => m.updateComponents?.components ?? []);
/** The merged data model of a response: "/" plus any /form, /ui and /view updates. */
const data = (body: { messages: { updateDataModel?: { path: string; value: Record<string, any> } }[] }) => {
  const out: Record<string, any> = {};
  for (const m of body.messages) {
    const u = m.updateDataModel;
    if (!u) continue;
    if (u.path === "/") Object.assign(out, u.value);
    else out[u.path.slice(1)] = u.value;
  }
  return out;
};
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

  it("partner payloads contain no margin or discount at any step; seller payloads do", async () => {
    const t = await setup();
    const partner = await t.tokenFor("partner"), seller = await t.tokenFor("seller");
    for (const step of [1, 2, 3]) {
      const p = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step }), partner)).json();
      const keys = allKeys(p);
      for (const k of ["marginPct", "discountPct", "contractual", "additional", "totalPct", "credits"]) expect(keys.has(k), `partner step ${step} ${k}`).toBe(false);
      expect(text(p)).not.toContain("margin");
      expect(text(p)).not.toContain("discount");
    }
    const s3 = text(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 3 }), seller)).json());
    expect(s3).toContain("seller margin");
    expect(s3).toContain("contractual discount");
  });

  it("customer sees list and the customer price, never the partner price", async () => {
    const t = await setup();
    const partner = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 3 }), await t.tokenFor("partner"))).json();
    const partnerTotal = data(partner).view.stats.find((x: { label: string }) => x.label === "Partner Amount").value;
    expect(partnerTotal).toBe("$123,480.00");
    const partnerUnits = data(partner).view.lineRows.filter((r: { kind: string }) => r.kind !== "group").map((r: { cells: { unitNet: string } }) => r.cells.unitNet);
    for (const step of [1, 2, 3]) {
      const c = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step }), await t.tokenFor("customer", ["quote:read"]))).json();
      const s = JSON.stringify(c);
      expect(s, `step ${step}`).not.toContain("123,480");
      expect(text(c)).not.toContain("margin");
      expect(text(c)).not.toContain("discount");
      expect(text(c)).not.toContain("partner price");
      expect(text(c)).not.toContain("partner amount");
      expect(text(c)).not.toContain("partner total");
      if (step === 3) {
        for (const u of partnerUnits) expect(s, u).not.toContain(`"unitNet":"${u}"`);
        const cols = comps(c).find((x) => x.id === "lineTable")!.columns.map((x: { label: string }) => x.label);
        expect(cols).toEqual(["", "Product Name", "QTY", "Terms (mo)", "Unit List Price", "Unit Net Price", "Net Total"]);
        expect(data(c).view.stats.map((x: { label: string }) => x.label)).toEqual(["List Amount", "Net Amount", "Total HW", "Total Subscription", "Total Services"]);
        // Customer price = partner unit price plus the 10% partner margin, rounded per unit, summed in cents.
        expect(data(c).view.stats[1].value).toBe("$135,831.33");
      }
    }
  });

  it("persona columns and stats on the Quote Builder", async () => {
    const t = await setup();
    const open3 = async (p: "partner" | "seller") => (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 3 }), await t.tokenFor(p))).json();
    const [pb, sb] = [await open3("partner"), await open3("seller")];
    const labels = (b: unknown) => comps(b as never).find((x) => x.id === "lineTable")!.columns.map((x: { label: string }) => x.label);
    expect(labels(pb)).toEqual(["", "Product Name", "QTY", "Terms (mo)", "Unit List Price", "Unit Partner Price", "Partner Total"]);
    expect(labels(sb)).toEqual(["", "Product Name", "QTY", "Terms (mo)", "Unit List Price", "Contractual Discount", "Additional Discount", "Total Discount", "Unit Net Price", "Total Credits", "Net Total"]);
    expect(data(pb).view.stats.map((x: { label: string }) => x.label)).toEqual(["List Amount", "Partner Amount", "Total HW", "Total Subscription", "Total Services"]);
    expect(data(sb).view.stats.map((x: { label: string }) => x.label)).toEqual(["List Amount", "Net Amount", "Blended Discount", "Total HW", "Total Subscription", "Total Services", "Seller Margin"]);
    expect(data(sb).view.stats.slice(3, 6).every((x: { tag?: string }) => x.tag === "30.00%")).toBe(true);
    // Same quote, same amounts: the partner price is the seller's net.
    expect(data(pb).view.stats[1].value).toBe(data(sb).view.stats[1].value);
    // The lines add up to the stats.
    const sum = (b: unknown) => data(b as never).view.lineRows.filter((r: { kind: string }) => r.kind !== "group").reduce((s: number, r: { cells: { netTotal: string } }) => s + Math.round(Number(r.cells.netTotal.replace(/[$,]/g, "")) * 100), 0) / 100;
    expect(sum(sb)).toBe(123480);
  });

  it("a forged persona header changes nothing", async () => {
    const t = await setup();
    const partner = await t.tokenFor("partner");
    const forged = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 3 }), partner, { "X-Demo-Persona": "seller", "X-Persona": "seller" })).json();
    const plain = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 3 }), partner)).json();
    expect(forged).toEqual(plain);
    expect(text(forged)).not.toContain("margin");
  });

  it("applies edits, then rejects them after submit; approves lazily after 2 seconds", async () => {
    let clock = Date.parse("2026-11-26T10:00:00Z");
    const t = await setup({ now: () => clock });
    const seller = await t.tokenFor("seller");
    const r1 = await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", step: 2, capacityTb: 500 }), seller)).json();
    expect(data(r1).view.specs.find((x: { label: string }) => x.label === "Usable Capacity").value).toBe("500 TB");
    const sub = await (await t.post("/a2ui", t.action("quote.submit", { quoteId: "Q-1042", step: 3 }), seller)).json();
    expect(sub.outcomes).toEqual([{ type: "quote.submitted", quoteId: "Q-1042" }]);
    expect(data(sub).view).toMatchObject({ locked: true, statusLabel: "Pending approval" });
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
    const open = async (t: Awaited<ReturnType<typeof setup>>) => JSON.stringify(await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 2 }), await t.tokenFor("partner"))).json());
    expect(await open(off)).not.toContain("StatRow");
    expect(await open(on)).toContain("StatRow");
    const m = await (await on.describeGet("/.well-known/service-manifest.json")).json();
    expect(m.version).toBe("2.3.1");
    expect(m.interfaces.a2ui.catalogs).toEqual([{ id: expect.stringContaining("/a2ui/catalogs/sales/v2/catalog.json"), minVersion: "2.0" }]);
    expect((await (await on.app.request("/health")).json()).version).toBe("2.3.1");
  });
});

describe("service-to-service and public endpoints", () => {
  it("creates a sized quote on the Quote Builder (step 3) and records the calling app", async () => {
    const t = await setup();
    const r = await t.post("/quotes", { opportunityId: "006-4MT9", capacityTb: 350, termMonths: 36 }, await t.tokenFor("seller"));
    expect(r.status).toBe(201);
    const body = await r.json();
    expect(body.quote).toMatchObject({ id: "Q-1043", step: 3, capacityTb: 350, termMonths: 36, productId: "purpleblock-stor65", name: "Contoso Health quote" });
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
  it("serves manifest, OpenAPI and examples only to Almanac's discovery token; health to anyone", async () => {
    const t = await setup();
    expect((await t.app.request("/health")).status).toBe(200);
    for (const path of ["/.well-known/service-manifest.json", "/openapi.json", "/examples/quote-builder-step1-partner.json"]) {
      expect((await t.app.request(path)).status, path).toBe(401);
      // An app token (even one for this service) doesn't open discovery files; another service's discovery token neither.
      expect((await t.app.request(path, { headers: { authorization: `Bearer ${await t.tokenFor("seller")}` } })).status, path).toBe(403);
      expect((await t.describeGet(path, "sales.agent")).status, path).toBe(401);
    }
    // A discovery token opens nothing else.
    expect((await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042" }), await t.describeToken())).status).toBe(403);
    expect((await t.app.request("/quotes", { headers: { authorization: `Bearer ${await t.describeToken()}` } })).status).toBe(403);
    const m = await (await t.describeGet("/.well-known/service-manifest.json")).json();
    expect(m).toMatchObject({ id: "sales.quote", version: "2.2.1", schemaVersion: "1" });
    expect((await t.describeGet("/openapi.json")).status).toBe(200);
    for (const url of m.interfaces.a2ui.surfaces[0].examples) {
      const ex = await (await t.describeGet(new URL(url).pathname)).json();
      expect(ex.messages.length).toBeGreaterThan(0);
      if (ex.persona !== "seller") expect(text(ex)).not.toContain("margin");
    }
  });
});

describe("read-only callers", () => {
  it("a caller with only quote:read can open and move through steps, sees no edit controls, and changes nothing", async () => {
    const { tokenFor, action, post, store } = await setup();
    const reader = await tokenFor("customer", ["quote:read"]);
    const open = await post("/a2ui", action("quote.open", { quoteId: "Q-1042", step: 3 }), reader);
    expect(open.status).toBe(200);
    const body = JSON.stringify(await open.json());
    expect(body).not.toContain("quote.submit");
    expect(body).not.toContain("quote.save");
    const before = (await store.get("Q-1042"))!.step;
    const back = await post("/a2ui", action("quote.prevStep", { quoteId: "Q-1042", step: 3 }), reader);
    expect(back.status).toBe(200);
    const backBody = JSON.stringify(await back.json());
    expect(backBody).not.toContain("quote.setTerm");
    expect((await store.get("Q-1042"))!.step).toBe(before);
    const edit = await post("/a2ui", action("quote.setTerm", { quoteId: "Q-1042", termMonths: 60 }), reader);
    expect(edit.status).toBe(403);
  });
});

describe("quote flow on sales/v2 (2.2)", () => {
  const open = async (t: Awaited<ReturnType<typeof setup>>, step: number, tok: string) => (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step }), tok)).json();

  it("steps are 1-based in the context, /view/step and the stored quote; the Stepper gets the zero-based index", async () => {
    const t = await setup();
    const seller = await t.tokenFor("seller");
    const b1 = await open(t, 1, seller);
    expect(b1.messages[0].createSurface.catalogId).toMatch(/\/a2ui\/catalogs\/sales\/v2\/catalog\.json$/);
    expect(data(b1).view).toMatchObject({ step: 1, stepIndex: 0 });
    expect(comps(b1).find((x) => x.id === "stepper")).toMatchObject({ current: { "@path": "/view/stepIndex" } });
    const n = await (await t.post("/a2ui", t.action("quote.nextStep", { quoteId: "Q-1042", step: 1 }), seller)).json();
    expect(data(n).view).toMatchObject({ step: 2, stepIndex: 1 });
    expect((await t.store.get("Q-1042"))!.step).toBe(2);
    // A surface rendered before 2.2 sends a 0-based fromStep: 1 means Configure, so Next goes to the Quote Builder.
    const legacy = await (await t.post("/a2ui", t.action("quote.nextStep", { quoteId: "Q-1042", fromStep: 1 }), seller)).json();
    expect(data(legacy).view.step).toBe(3);
    expect((await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 0 }), seller)).status).toBe(400);
    expect((await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 4 }), seller)).status).toBe(400);
  });

  it("stored quotes from before 2.2 have their 0-based step converted", async () => {
    const { normalize } = await import("../src/store.js");
    const old = normalize({ id: "Q-1", opportunityId: "006-8KX2", capacityTb: 350, termMonths: 36, workload: "vmware", status: "draft", updatedAt: "2026-01-01T00:00:00.000Z", step: 2 } as never);
    expect(old).toMatchObject({ v: 2, step: 3, subscriptionLevel: "Platinum", billingFrequency: "Monthly", expiresOn: "2026-01-31" });
    expect(normalize(old).step).toBe(3);
    // Old subscription names map to Platinum and Bronze.
    expect(normalize({ ...old, subscriptionLevel: "Tessera//Forever" } as never).subscriptionLevel).toBe("Platinum");
    expect(normalize({ ...old, subscriptionLevel: "PurpleStar//Foundation" } as never).subscriptionLevel).toBe("Bronze");
  });

  it("frame: breadcrumbs to the opportunity, stepper, notice, action bar; Exit goes to the opportunity", async () => {
    const t = await setup();
    const c = comps(await open(t, 1, await t.tokenFor("partner")));
    expect(c.find((x) => x.id === "root")!.children).toEqual(["crumbs", "stepper", "notice", "tabs", "bar"]);
    const crumbs = c.find((x) => x.id === "crumbs")!.items;
    expect(crumbs.map((i: { action?: { event: { name: string } } }) => i.action?.event.name)).toEqual(["portal.openOpportunities", "portal.openOpportunity", undefined]);
    expect(crumbs[1].action.event.context).toEqual({ opportunityId: "006-8KX2" });
    const bar = c.find((x) => x.id === "bar")!.actions;
    expect(bar.map((a: { id: string }) => a.id)).toEqual(["exit", "next"]);
    expect(bar[0].action.event).toEqual({ name: "portal.openOpportunity", context: { opportunityId: "006-8KX2" } });
  });

  it("step 1: filters and view toggle bound to /ui, ProductGrid bound to them and to /form/product", async () => {
    const t = await setup();
    const seller = await t.tokenFor("seller");
    const body = await open(t, 1, seller);
    const c = comps(body);
    const grid = c.find((x) => x.id === "products")!;
    expect(grid).toMatchObject({ component: "ProductGrid", query: { "@path": "/ui/query" }, skuType: { "@path": "/ui/skuType" }, family: { "@path": "/ui/family" }, line: { "@path": "/ui/line" }, generation: { "@path": "/ui/generation" }, capacity: { "@path": "/ui/capacity" }, selected: { "@path": "/form/product" }, action: { event: { name: "quote.setProduct" } } });
    expect(c.find((x) => x.id === "fFamily")).toMatchObject({ component: "ChoicePicker", mode: "multiple", value: { "@path": "/ui/family" } });
    expect(c.find((x) => x.id === "fCap")).toMatchObject({ component: "Slider", value: { "@path": "/ui/capacity" } });
    expect(c.find((x) => x.id === "fCap")!.action).toBeUndefined();
    expect(data(body).ui).toMatchObject({ query: "", family: [], capacity: 350, layout: ["grid"] });
    expect(data(body).view.products.map((p: { id: string }) => p.id)).toContain("purpleblock-stor65");
    expect(data(body).view.products.every((p: { facets: { skuType: string } }) => p.facets.skuType === "Products")).toBe(true);
    const picked = await (await t.post("/a2ui", t.action("quote.setProduct", { quoteId: "Q-1042", step: 1, productId: "purplefile-blade55" }), seller)).json();
    // Data only: no component replacement for a field change.
    expect(comps(picked)).toEqual([]);
    expect(data(picked).form.product).toBe("purplefile-blade55");
    expect((await t.store.get("Q-1042"))!.productId).toBe("purplefile-blade55");
  });

  it("step 2: product, subscription and services panels and the Sites column; config edits are data-only", async () => {
    const t = await setup();
    const seller = await t.tokenFor("seller");
    const c = comps(await open(t, 2, seller));
    expect(c.find((x) => x.id === "cfgGrid")).toMatchObject({ component: "Grid", columns: "minmax(0, 1fr) 380px", children: ["cfgMain", "cfgSites"] });
    expect(c.find((x) => x.id === "pSub")).toMatchObject({ component: "Panel", title: "Subscription", collapsible: true });
    expect(c.find((x) => x.id === "pServices")).toMatchObject({ component: "Panel", title: "Professional Services", collapsible: true });
    expect(c.find((x) => x.id === "siteCards")).toMatchObject({ component: "SummaryCardList", items: { "@path": "/view/siteCards" } });
    expect(c.find((x) => x.id === "capSlider")).toMatchObject({ component: "Slider", min: 100, max: 4200, step: 25, unit: "TB", value: { "@path": "/form/capacity" }, disabled: { "@path": "/view/locked" } });
    expect(c.some((x) => x.id === "fName")).toBe(false);
    for (const [field, value] of [["connectivity", ["FC"]], ["dcPower", true], ["subscriptionLevel", ["Bronze"]], ["siteType", ["Dark Site"]], ["supportTier", ["Premium Plus"]], ["deliveryModel", ["Remote"]], ["installService", "install-remote"]] as const) {
      const r = await t.post("/a2ui", t.action("quote.setConfig", { quoteId: "Q-1042", step: 2, field, value }), seller);
      expect(r.status, field).toBe(200);
      expect(comps(await r.json()), field).toEqual([]);
    }
    const q = (await t.store.get("Q-1042"))!;
    expect([q.connectivity, q.dcPower, q.subscriptionLevel, q.siteType, q.supportTier, q.deliveryModel, q.installService]).toEqual(["FC", true, "Bronze", "Dark Site", "Premium Plus", "Remote", "install-remote"]);
    expect((await t.post("/a2ui", t.action("quote.setConfig", { quoteId: "Q-1042", field: "siteType", value: ["Moon base"] }), seller)).status).toBe(400);
    // A capacity outside the product's range switches to a product that fits, and resyncs /form.
    await t.post("/a2ui", t.action("quote.setProduct", { quoteId: "Q-1042", step: 2, productId: "purpleblock-perf45" }), seller);
    const big = await (await t.post("/a2ui", t.action("quote.setCapacity", { quoteId: "Q-1042", step: 2, capacityTb: 2000 }), seller)).json();
    expect(data(big).view.notice).toBe("Switched to PurpleBlock //Stor65 to fit 2000 TB.");
    expect(big.messages.some((m: { updateDataModel?: { path: string } }) => m.updateDataModel?.path === "/form")).toBe(true);
  });

  it("step 3: header, Documents dialog, form row, stats, schedule, line table and the action bar", async () => {
    const t = await setup();
    const writer = await t.tokenFor("partner");
    const w = await open(t, 3, writer);
    const c = comps(w);
    expect(c.find((x) => x.id === "root")!.children).toEqual(["crumbs", "stepper", "notice", "bHead", "bForm", "bStats", "bSchedule", "siteBadge", "applPanel", "disclaimer", "bar"]);
    expect(c.find((x) => x.id === "docsDlg")).toMatchObject({ component: "Dialog", label: "Documents", count: { "@path": "/view/documentsCount" } });
    expect(c.find((x) => x.id === "proposalBtn")!.action.event).toEqual({ name: "proposal.create", context: { quoteId: "Q-1042" } });
    expect(c.find((x) => x.id === "fExpires")).toMatchObject({ component: "Field", type: "date", value: { "@path": "/form/expiresOn" } });
    expect(c.find((x) => x.id === "bar")!.actions.map((a: { id: string }) => a.id)).toEqual(["exit", "back", "export", "save", "submit"]);
    expect(c.find((x) => x.id === "bar")!.actions.find((a: { id: string }) => a.id === "submit")).toMatchObject({ label: "Submit Quote for Approval", variant: "primary", disabled: { "@path": "/view/locked" } });
    expect(c.some((x) => x.component === "OptionTable")).toBe(false);
    expect(JSON.stringify(c)).not.toContain("Assumptions");
    expect(data(w).view).toMatchObject({ statusLabel: "Draft", approvalLabel: "Approval: not submitted", scheduleText: expect.stringContaining("No schedule"), disclaimer: expect.stringContaining("Illustrative") });
    const g = await (await t.post("/a2ui", t.action("quote.generateSchedule", { quoteId: "Q-1042", step: 3 }), writer)).json();
    expect(data(g).view.scheduleText).toBe("36 monthly payments of $3,430.00");
    await t.post("/a2ui", t.action("quote.setConfig", { quoteId: "Q-1042", step: 3, field: "billingFrequency", value: ["Annual"] }), writer);
    const g2 = await (await t.post("/a2ui", t.action("quote.generateSchedule", { quoteId: "Q-1042", step: 3 }), writer)).json();
    expect(data(g2).view.scheduleText).toBe("3 annual payments of $41,160.00");
    for (const [field, value] of [["name", "Northwind refresh"], ["expiresOn", "2027-01-15"]] as const)
      expect((await t.post("/a2ui", t.action("quote.setConfig", { quoteId: "Q-1042", step: 3, field, value }), writer)).status).toBe(200);
    expect((await t.post("/a2ui", t.action("quote.setConfig", { quoteId: "Q-1042", field: "expiresOn", value: "soon" }), writer)).status).toBe(400);
    const saved = await (await t.post("/a2ui", t.action("quote.save", { quoteId: "Q-1042", step: 3 }), writer)).json();
    expect(data(saved).view).toMatchObject({ title: "Northwind refresh", notice: "Saved Q-1042." });
  });

  it("readers get a locked surface without edit actions, Save or Submit", async () => {
    const t = await setup();
    const reader = await t.tokenFor("customer", ["quote:read"]);
    for (const step of [1, 2, 3]) {
      const b = await open(t, step, reader);
      expect(data(b).view.locked).toBe(true);
      const names = JSON.stringify(comps(b)).match(/"name":"quote\.\w+"/g) ?? [];
      expect(new Set(names.map((n) => n.slice(8, -1))), `step ${step}`).toEqual(new Set(step === 1 ? ["quote.nextStep"] : step === 2 ? ["quote.prevStep", "quote.nextStep"] : ["quote.prevStep"]));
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
    const created = await t.post("/quotes", { opportunityId: "006-4MT9", capacityTb: 350, termMonths: 36 }, seller);
    const id = (await created.json()).quote.id;
    const list = async (opp: string, tok?: string) => t.app.request(`/quotes?opportunityId=${opp}`, { headers: tok ? { authorization: `Bearer ${tok}` } : {} });
    expect((await list("006-4MT9")).status).toBe(401);
    const body = await (await list("006-4MT9", partner)).json();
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
    expect((await t.post("/quotes", { opportunityId: "006-4MT9", capacityTb: 350, termMonths: 36, pad: "x".repeat(70 * 1024) }, await t.tokenFor("seller"))).status).toBe(413);
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify(big))); c.close(); } });
    const r = await t.app.request("/a2ui", { method: "POST", body: stream, headers: { "content-type": "application/json", authorization: `Bearer ${await t.tokenFor("seller")}` }, duplex: "half" } as RequestInit);
    expect(r.status).toBe(413);
  });
});

describe("TCO dialog on the Quote Builder", () => {
  /** The quote app wired to the real TCO app, as the TCO_SERVICE binding would be. */
  async function withTco() {
    const { verifyToken } = await import("@purplestar/auth");
    const { createApp: tcoApp } = await import("../../tco-service/src/app.js");
    const { ISS } = await import("./helpers.js");
    let tcoApi: ReturnType<typeof tcoApp> | null = null;
    const t = await setup({
      tco: { async elements(token, body) { const r = await tcoApi!.request("/elements", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }); return r.ok ? r.json() : null; } },
    });
    tcoApi = tcoApp({
      verify: (r, requiredScope) => verifyToken(r, { issuer: ISS, jwksUrl: `${ISS}/.well-known/jwks.json`, audience: "sales.tco", requiredScope, fetcher: async () => new Response(JSON.stringify({ keys: [t.key.publicJwk] })) }),
      quotes: { get: async () => { throw new Error("not used"); } },
      config: { serviceId: "sales.tco", publicUrl: "https://sales-tco.test", tokenIssuer: ISS },
    });
    const tok = (p: "partner" | "seller" | "customer", scopes = ["quote:read", "quote:write", "tco:read"]) => t.tokenFor(p, scopes, ["sales.quote", "sales.tco"]);
    return { ...t, tok };
  }

  it("partners get picker and chart, sellers picker and table, customers chart and table; only on step 3", async () => {
    const t = await withTco();
    const roots = async (p: "partner" | "seller" | "customer", scopes?: string[]) => {
      const b = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 3 }), await t.tok(p, scopes))).json();
      return { dlg: comps(b).find((x) => x.id === "tcoDlg")!, b };
    };
    const p = await roots("partner");
    expect(p.dlg).toMatchObject({ component: "Dialog", label: "TCO", children: ["tco_picker", "tco_chart", "tco_note"] });
    expect(data(p.b).tco.chart).toMatch(/^data:image\/svg\+xml;base64,/);
    expect((await roots("seller")).dlg.children).toEqual(["tco_picker", "tco_view", "tco_note"]);
    const c = await roots("customer", ["quote:read", "tco:read"]);
    expect(c.dlg.children).toEqual(["tco_chart", "tco_view", "tco_note"]);
    expect(JSON.stringify(c.b)).not.toContain("123,480");
    const s2 = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 2 }), await t.tok("partner"))).json();
    expect(comps(s2).some((x) => x.id === "tcoDlg")).toBe(false);
  });

  it("a competitor change refetches the parts and keeps a writer's choice on the draft", async () => {
    const t = await withTco();
    const seller = await t.tok("seller");
    const r = await (await t.post("/a2ui", t.action("quote.setCompetitor", { quoteId: "Q-1042", step: 3, vendor: ["Vendor C"], model: ["Generic legacy array"] }), seller)).json();
    expect(data(r).tco).toMatchObject({ vendor: ["Vendor C"], model: ["Hybrid H20"] });
    expect(comps(r).find((x) => x.id === "tco_model")!.options.map((o: { value: string }) => o.value)).toEqual(["Hybrid H20"]);
    expect((await t.store.get("Q-1042"))!.competitorVendor).toBe("Vendor C");
  });

  it("without TCO access the dialog says so and the quote still works", async () => {
    const t = await withTco();
    const b = await (await t.post("/a2ui", t.action("quote.open", { quoteId: "Q-1042", step: 3 }), await t.tok("partner", ["quote:read", "quote:write"]))).json();
    expect(comps(b).find((x) => x.id === "tcoDlg")!.children).toEqual(["tcoMissing"]);
    expect(comps(b).find((x) => x.id === "tcoMissing")!.text).toBe("TCO estimate unavailable right now.");
    expect(data(b).view.stats.length).toBe(5);
  });
});
