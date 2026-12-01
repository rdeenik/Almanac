import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import { CATALOG_IDS } from "@purplestar/contracts";
import { Frozen, loadDeclaredCatalogs, validatePayload, parseCatalogRef } from "../src/index.js";
import { fsFileSource } from "../src/fs-files.js";
import { setup, describeGet } from "../../../services/quote-service/test/helpers.js";

const frozen = new Frozen(fsFileSource(resolve(__dirname, "../../..")), "https://almanac.test");
const load = (refs: string[]) => loadDeclaredCatalogs(frozen, refs.map((r) => parseCatalogRef(r)!));

describe("validate payload", () => {
  it("accepts every quote service example", async () => {
    const { app } = await setup({ powerSpace: true });
    for (const step of [1, 2, 3]) for (const p of ["partner", "seller", "customer"]) {
      const ex = await (await describeGet(app, `/examples/quote-builder-step${step}-${p}.json`, "sales.quote")).json() as { messages: unknown[]; catalogs: string[] };
      expect(ex.catalogs).toEqual([`${CATALOG_IDS.salesV2}@2.0`]);
      const { docs, errors } = await load(ex.catalogs);
      expect(errors).toEqual([]);
      const r = validatePayload(ex.messages, docs);
      expect(r.errors, `step${step}-${p}`).toEqual([]);
    }
  });

  it("catches a component outside the declared catalogs", async () => {
    // StatRow is only in sales 1.1. A payload declaring sales 1.0 can't use it.
    const { docs } = await load([`${CATALOG_IDS.core}@1.0`, `${CATALOG_IDS.sales}@1.0`]);
    const r = validatePayload([
      { version: "1.0", createSurface: { surfaceId: "s", catalogId: CATALOG_IDS.core, components: [
        { id: "root", component: "Column", children: ["power"] },
        { id: "power", component: "StatRow", "@catalogId": CATALOG_IDS.sales, label: "Power", value: "3.1", unit: "kW" },
      ] } },
    ], docs);
    expect(r.ok).toBe(false);
    expect(r.errors[0].error).toMatch(/StatRow is not in sales\/v1@1.0/);
  });

  it("points to @catalogId when a component is in another declared catalog", async () => {
    const { docs } = await load([`${CATALOG_IDS.core}@1.0`, `${CATALOG_IDS.sales}@1.1`]);
    const r = validatePayload([{ version: "1.0", createSurface: { surfaceId: "s", catalogId: CATALOG_IDS.core, components: [{ id: "root", component: "Stepper", steps: ["a"], current: 0 }] } }], docs);
    expect(r.errors[0].error).toMatch(/set "@catalogId"/);
  });

  it("rejects styling, bad ids and unknown props", async () => {
    const { docs } = await load([`${CATALOG_IDS.core}@1.0`]);
    const r = validatePayload([
      { version: "1.0", createSurface: { surfaceId: "s", catalogId: CATALOG_IDS.core, components: [
        { id: "root", component: "Text", text: "hi", style: { color: "red" } },
        { id: "bad-id", component: "Text", text: "x" },
        { id: "noText", component: "Text" },
      ] } },
    ], docs);
    const msgs = r.errors.map((e) => e.error).join("\n");
    expect(msgs).toMatch(/unknown property "style" \(no styling/);
    expect(msgs).toMatch(/UAX #31/);
    expect(msgs).toMatch(/noText \(Text\)/);
  });

  it("reports undeclared and missing catalog versions", async () => {
    const { errors } = await load([`${CATALOG_IDS.sales}@1.9`, "https://evil.example/a2ui/catalogs/sales/v1/catalog.json@1.0"]);
    expect(errors.join("\n")).toMatch(/no version 1.9 \(latest is 1.2\)/);
    expect(errors.join("\n")).toMatch(/not an Almanac catalog/);
  });
});

describe("sales/v2 example payloads", () => {
  it("every reference example validates against the sales/v2 2.0 contract", async () => {
    const { catalogAt } = await import("@purplestar/catalogs");
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const doc = catalogAt("sales", 2, "2.0")!;
    const docs = new Map([[CATALOG_IDS.salesV2, doc]]);
    for (const svc of ["quote", "quote-agent", "tco", "proposal"]) {
      const sets = JSON.parse(readFileSync(resolve(process.cwd(), `packages/catalogs/examples/${svc}/examples.json`), "utf8").replaceAll("{{PLATFORM_URL}}", CATALOG_IDS.core.replace(/\/a2ui\/catalogs\/.*$/, "")));
      for (const set of sets) {
        const r = validatePayload(set.messages, docs);
        expect(r.errors, `${svc} "${set.title}"`).toEqual([]);
      }
    }
  });
});

describe("TCO and proposal service examples", () => {
  it("validate against sales/v2 2.0", async () => {
    const { catalogAt } = await import("@purplestar/catalogs");
    const { createApp: tcoApp } = await import("../../../services/tco-service/src/app.js");
    const { createApp: proposalApp } = await import("../../../services/proposal-service/src/app.js");
    const cfg = { publicUrl: "https://x.test", tokenIssuer: "https://almanac.test" };
    const verify = async () => ({ ok: true, claims: {} }) as never; // discovery files only check that a token verified
    const apps = [
      tcoApp({ verify, quotes: { get: async () => { throw new Error("unused"); } }, config: { ...cfg, serviceId: "sales.tco" } }),
      proposalApp({ verify, upstreams: {} as never, config: { ...cfg, serviceId: "sales.proposal" } }),
    ];
    const docs = new Map([[CATALOG_IDS.salesV2, catalogAt("sales", 2, "2.0")!]]);
    for (const app of apps) {
      const m = await (await app.request("/.well-known/service-manifest.json")).json() as any;
      for (const url of m.interfaces.a2ui.surfaces[0].examples) {
        const ex = await (await app.request(new URL(url).pathname)).json() as any;
        expect(validatePayload(ex.messages, docs).errors, url).toEqual([]);
      }
    }
  });
});
