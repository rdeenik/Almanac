import { describe, it, expect, beforeEach } from "vitest";
import { resolve as resolvePath } from "node:path";
import { readFileSync } from "node:fs";
import { CATALOG_IDS, PLATFORM_URL, THEME_NAMES } from "@purplestar/contracts";
import { THEMES } from "../../../packages/tokens/src/core.js";
import { Registry, ServiceStore, Frozen, createSafeFetch, evaluateManifest, registerVersion, resolve, listServices, substitute, isPrivateAddress, type RegistrationDeps } from "../src/index.js";
import { memorySql } from "../src/memory-sql.js";
import { fsFileSource } from "../src/fs-files.js";
import { setup, ISS, describeToken } from "../../../services/quote-service/test/helpers.js";

const root = resolvePath(__dirname, "../../..");
const schema = JSON.parse(substitute(readFileSync(resolvePath(root, "schemas/service-manifest.schema.json"), "utf8"), "https://almanac.test"));
const MANIFEST = "https://sales-quote.test/.well-known/service-manifest.json";

let deps: RegistrationDeps, reg: Registry, store: ServiceStore;
let quote: Awaited<ReturnType<typeof setup>>;

async function build(powerSpace = false) {
  quote = await setup({ powerSpace });
  const sql = memorySql();
  reg = new Registry(sql);
  store = new ServiceStore(sql);
  // The registry adds its discovery token to reads of a service's host (platform/api describe.ts); do the same here.
  const asAlmanac = async (r: Request) => { const h = new Headers(r.headers); h.set("authorization", `Bearer ${await describeToken("sales.quote")}`); return quote.app.fetch(new Request(r, { headers: h })); };
  const bindings = new Map<string, Fetcher>([["sales-quote.test", { fetch: asAlmanac } as unknown as Fetcher]]);
  deps = { registry: reg, store, frozen: new Frozen(fsFileSource(root), "https://almanac.test"), fetch: createSafeFetch({ bindings, development: false, resolve: async () => ["104.16.0.1"] }), issuer: ISS, development: false, schema };
  await reg.createService({ id: "sales.quote", name: "Quote", domain: "sales", owner_team: "CPQ", contact_email: "cpq@example.com", allowed_host: "sales-quote.test" }, "admin");
  await reg.createService({ id: "sales.agent", name: "Agent", domain: "sales", owner_team: "AI", contact_email: "ai@example.com", allowed_host: "sales-agent.test" }, "admin");
}
const svc = (id: string) => reg.getService(id).then((s) => s!);

beforeEach(() => build());

describe("registration", () => {
  it("registers the quote service, validating examples and indexing its OpenAPI operations", async () => {
    const r = await registerVersion(await svc("sales.quote"), MANIFEST, deps, "svc_test");
    expect(r.report.errors).toEqual([]);
    expect(r.status).toBe(201);
    // The quote service needs sales/v2 2.0, which @purplestar/a2ui-react 1.0.0 renders.
    expect([...r.report.compatibleRenderers].sort()).toEqual(["1.0.0"]);
    expect(r.report.interfaces.map((i) => `${i.type}:${i.level}:${i.ok}`)).toEqual(["a2ui:validated:true", "api:documented:true"]);
    expect(r.report.health?.ok).toBe(true);
  });

  it("is idempotent for identical content and refuses changed content", async () => {
    const first = await registerVersion(await svc("sales.quote"), MANIFEST, deps, "svc_test");
    const again = await registerVersion(await svc("sales.quote"), MANIFEST, deps, "svc_test");
    expect(again.status).toBe(200);
    expect(again.idempotent).toBe(true);
    expect(again.report).toEqual(first.report);
    // Same version, different content: change the service's description through a wrapped fetcher.
    deps.fetch = wrap(deps.fetch, (m) => ({ ...m, description: "Changed" }));
    const changed = await registerVersion(await svc("sales.quote"), MANIFEST, deps, "svc_test");
    expect(changed.status).toBe(409);
    expect(changed.report.errors[0]).toMatch(/already registered with different content/);
  });

  it("refuses a manifest whose id is another service", async () => {
    const r = await registerVersion(await svc("sales.agent"), MANIFEST, deps, "svc_test");
    expect(r.status).toBe(422);
    expect(r.report.errors[0]).toMatch(/must be on sales.agent's allowed host/);
    const inline = await evaluateManifest("sales.agent", { manifest: await (await quote.describeGet("/.well-known/service-manifest.json")).json() }, deps);
    expect(inline.report.errors.join("\n")).toMatch(/Manifest id sales.quote does not match sales.agent/);
  });

  it("refuses a manifest on another host and URLs off the allowed host", async () => {
    const r = await registerVersion(await svc("sales.quote"), "https://evil.example/.well-known/service-manifest.json", deps, "svc_test");
    expect(r.status).toBe(422);
    expect(r.report.errors[0]).toMatch(/allowed host sales-quote.test/);
    deps.fetch = wrap(deps.fetch, (m) => ({ ...m, health: "https://evil.example/health" }));
    const off = await registerVersion(await svc("sales.quote"), MANIFEST, deps, "svc_test");
    expect(off.report.errors.join("\n")).toMatch(/health \(https:\/\/evil.example\/health\) is not on the allowed host/);
  });

  it("refuses scopes outside the service prefix and a lower version", async () => {
    deps.fetch = wrap(deps.fetch, (m) => ({ ...m, auth: { ...m.auth, scopes: { ...m.auth.scopes, "agent:chat": "x" } } }));
    const r = await evaluateManifest("sales.quote", { manifestUrl: MANIFEST }, deps);
    expect(r.report.errors.join("\n")).toMatch(/Scope agent:chat must use the service's own prefix "quote:"/);

    await build(true); // 1.2.0 (power and space)
    expect((await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t")).status).toBe(201);
    deps.fetch = wrap(deps.fetch, (m) => ({ ...m, version: "1.0.5" }));
    const lower = await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t");
    expect(lower.status).toBe(422);
    expect(lower.report.errors[0]).toMatch(/not higher than the latest active version 2.3.1/);
  });

  it("refuses an example that uses a component outside the declared catalogs", async () => {
    // The sales/v2 quote flow declaring only core/v1 1.0 must fail.
    await build(true);
    deps.fetch = wrap(deps.fetch, (m) => ({ ...m, interfaces: { ...m.interfaces, a2ui: { ...m.interfaces.a2ui, catalogs: [{ id: CATALOG_IDS.core, minVersion: "1.0" }] } } }));
    const r = await evaluateManifest("sales.quote", { manifestUrl: MANIFEST }, deps);
    expect(r.report.accepted).toBe(false);
    expect(r.report.errors.join("\n")).toMatch(/sales\/v2\/catalog\.json is not one of the declared catalogs/);
  });

  it("refuses private addresses", async () => {
    expect(isPrivateAddress("10.1.2.3")).toBe(true);
    expect(isPrivateAddress("172.20.0.1")).toBe(true);
    expect(isPrivateAddress("fd00::1")).toBe(true);
    expect(isPrivateAddress("104.16.0.1")).toBe(false);
    await reg.updateServiceHost("sales.agent", "internal.example", "admin");
    const f = createSafeFetch({ bindings: new Map(), development: false, resolve: async () => ["10.0.0.5"] });
    await expect(f("https://internal.example/x")).rejects.toThrow(/private address/);
    await expect(f("http://sales-quote.test/x")).rejects.toThrow(/not HTTPS/);
  });
});

describe("resolve", () => {
  it("resolves the quote service to exact tarballs, catalogs and auth details", async () => {
    await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t");
    const r: any = await resolve({ services: [{ id: "sales.quote" }], theme: "classic" }, { store, frozen: deps.frozen, linkBase: "https://almanac.test" });
    expect(r.ok).toBe(true);
    expect(r.packages["@purplestar/a2ui-react"].tarball).toBe("https://almanac.test/packages/purplestar-a2ui-react/1.0.0.tgz");
    expect(r.install).toContain("https://almanac.test/packages/purplestar-tokens/1.1.0.tgz");
    expect(r.catalogs).toEqual([{ id: CATALOG_IDS.salesV2, version: "2.0" }]);
    expect(r.auth.tokenEndpoint).toBe(`${ISS}/oauth/token`);
    expect(r.rendererSetup).toContain(`theme: "classic"`);
  });

  it("resolves services on sales/v1 and sales/v2 to the one renderer that draws both majors", async () => {
    const fixtures = JSON.parse(readFileSync(resolvePath(__dirname, "fixtures/conflict.json"), "utf8").split("{{PLATFORM_URL}}").join(PLATFORM_URL));
    await reg.createService({ id: "sales.proposal", name: "Proposal", domain: "sales", owner_team: "x", contact_email: "x@example.com", allowed_host: "sales-proposal.test" }, "admin");
    for (const f of fixtures) await store.insertVersion({ service_id: f.id, version: f.version, manifest: JSON.stringify(f), manifest_sha256: f.version, status: "active", replacement: null, validation_report: "{}" });
    const r: any = await resolve({ services: [{ id: "sales.quote" }, { id: "sales.proposal" }] }, { store, frozen: deps.frozen, linkBase: "https://almanac.test" });
    expect(r.ok).toBe(true);
    expect(r.packages["@purplestar/a2ui-react"].version).toBe("1.0.0");
  });

  it("returns a readable conflict for two services needing different catalog majors", async () => {
    // A major no published renderer implements (sales/v3) next to sales/v1.
    const fixtures = JSON.parse(readFileSync(resolvePath(__dirname, "fixtures/conflict.json"), "utf8").split("{{PLATFORM_URL}}").join(PLATFORM_URL)
      .replace('sales/v2/catalog.json", "minVersion": "2.0"', 'sales/v3/catalog.json", "minVersion": "3.0"').replace("on sales/v2", "on sales/v3"));
    await reg.createService({ id: "sales.proposal", name: "Proposal", domain: "sales", owner_team: "x", contact_email: "x@example.com", allowed_host: "sales-proposal.test" }, "admin");
    for (const f of fixtures) await store.insertVersion({ service_id: f.id, version: f.version, manifest: JSON.stringify(f), manifest_sha256: f.version, status: "active", replacement: null, validation_report: "{}" });
    const r: any = await resolve({ services: [{ id: "sales.quote" }, { id: "sales.proposal" }] }, { store, frozen: deps.frozen, linkBase: "https://almanac.test" });
    expect(r.ok).toBe(false);
    expect(r.error).toBe("conflict");
    expect(r.message).toMatch(/sales\.quote 3\.0\.0 needs sales\/v3/);
    expect(r.options).toContain("Pin sales.quote to 2.3.0, which uses sales/v1.");
  });
});

describe("search", () => {
  it("finds OpenAPI operations and surfaces in one query", async () => {
    await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t");
    const ops = await listServices(reg, store, { q: "price preview" });
    expect(ops[0].id).toBe("sales.quote");
    expect(ops[0].matches?.map((m) => m.kind)).toContain("operation");
    const surf = await listServices(reg, store, { q: "submit" });
    expect(surf[0].matches?.some((m) => m.kind === "surface" || m.kind === "action")).toBe(true);
    expect(await listServices(reg, store, { q: "kubernetes" })).toEqual([]);
    expect((await listServices(reg, store, { interface: "api" })).length).toBe(1);
    expect((await listServices(reg, store, { catalog: "sales/v2" })).length).toBe(1);
  });
});

describe("contracts", () => {
  it("THEME_NAMES matches the tokens package", () => expect([...THEME_NAMES]).toEqual([...THEMES]));
});

/** Rewrites the manifest a fetcher returns. */
function wrap(f: RegistrationDeps["fetch"], edit: (m: any) => any): RegistrationDeps["fetch"] {
  return async (url, init) => {
    const r = await f(url, init);
    return url.endsWith("service-manifest.json") ? { ...r, text: JSON.stringify(edit(JSON.parse(r.text))) } : r;
  };
}

describe("sandbox apps and app checks", () => {
  it("creates a customer, read-only sandbox app limited to sandbox-capable services", async () => {
    await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t");
    await reg.createBuilder({ id: "ana", name: "Ana", email: "ana@example.com" }, "admin");
    const { createSandboxApp } = await import("../src/index.js");
    const app = await createSandboxApp(reg, store, "ana", { name: "My portal", services: ["sales.quote", "sales.agent"] });
    expect(app).toMatchObject({ clientId: "sandbox.my-portal", persona: "customer", scopes: ["quote:read"], audiences: ["sales.quote"] });
    expect(app.skipped).toEqual([{ service: "sales.agent", reason: "not registered" }]);
    expect(app.clientSecret.startsWith("app_")).toBe(true);
    const days = (Date.parse(app.expiresAt) - Date.now()) / 86400_000;
    expect(Math.round(days)).toBe(14);
    const client = await reg.getClient(app.clientId);
    expect(client?.sandbox).toBe(true);
    expect(client?.created_by).toBe("builder:ana");
  });

  it("lets a builder delete only their own sandbox apps; the secret stops working at once", async () => {
    await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t");
    await reg.createBuilder({ id: "ana", name: "Ana", email: "ana@example.com" }, "admin");
    await reg.createBuilder({ id: "bo", name: "Bo", email: "bo@example.com" }, "admin");
    const { createSandboxApp, deleteSandboxApp } = await import("../src/index.js");
    const app = await createSandboxApp(reg, store, "ana", { name: "Throwaway", services: ["sales.quote"] });
    await expect(deleteSandboxApp(reg, "bo", app.clientId)).rejects.toThrow(/No sandbox app/);
    await expect(deleteSandboxApp(reg, "ana", "portal.partner")).rejects.toThrow(/No sandbox app/);
    expect(await deleteSandboxApp(reg, "ana", app.clientId)).toEqual({ deleted: app.clientId });
    expect(await reg.getClient(app.clientId)).toBeFalsy();
    expect(await reg.verifyCredential(app.clientSecret, ["app"])).toBeNull();
  });

  it("removes a suspended builder with their keys and sandbox apps, and keeps the audit trail", async () => {
    await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t");
    await reg.createBuilder({ id: "ana", name: "Ana", email: "ana@example.com" }, "admin");
    const key = (await reg.issueCredential("builder", "ana", "admin")).secret;
    const { createSandboxApp } = await import("../src/index.js");
    const app = await createSandboxApp(reg, store, "ana", { name: "Old", services: ["sales.quote"] });
    await expect(reg.deleteBuilder("ana", "admin")).rejects.toThrow(/Suspend ana/);
    await reg.setBuilderStatus("ana", "suspended", "admin");
    await reg.deleteBuilder("ana", "admin");
    expect(await reg.getBuilder("ana")).toBeFalsy();
    expect(await reg.getClient(app.clientId)).toBeFalsy();
    expect(await reg.verifyCredential(key, ["builder"])).toBeNull();
    expect(await reg.verifyCredential(app.clientSecret, ["app"])).toBeNull();
    expect((await reg.listAudit()).find((a) => a.action === "builder.delete")).toMatchObject({ subject: "ana", actor: "admin" });
    await expect(reg.deleteBuilder("ana", "admin")).rejects.toThrow(/No builder/);
  });

  it("stores an app's URL, and only safe ones", async () => {
    await reg.createClient({ id: "portal.x", type: "app", name: "X", persona: "seller", scopes: [], audiences: [], sandbox: false, created_by: "t", url: "https://x.example.com" }, "admin");
    expect((await reg.getClient("portal.x"))?.url).toBe("https://x.example.com/");
    await reg.updateClient("portal.x", { url: "" }, "admin");
    expect((await reg.getClient("portal.x"))?.url).toBeNull();
    await reg.updateClient("portal.x", { url: "http://localhost:8802/" }, "admin");
    expect((await reg.getClient("portal.x"))?.url).toBe("http://localhost:8802/");
    for (const bad of ["javascript:alert(1)", "http://x.example.com", "https://u:p@x.example.com", "/relative", "data:text/html,x"]) {
      await expect(reg.updateClient("portal.x", { url: bad }, "admin")).rejects.toThrow(/App URL/);
    }
    expect((await reg.getClient("portal.x"))?.url).toBe("http://localhost:8802/");
  });

  it("flags the usual app mistakes", async () => {
    await registerVersion(await svc("sales.quote"), MANIFEST, deps, "t");
    const { checkApp } = await import("../src/index.js");
    const r = await checkApp({
      packageJson: { dependencies: { "@purplestar/a2ui-react": "https://almanac.test/packages/purplestar-a2ui-react/1.0.0.tgz", "@purplestar/tokens": "^1.0.0" } },
      usedSurfaces: ["sales.quote/quote.builder", "sales.quote/quote.nope"],
      tokenOverrides: { "--ps-theme-accent": "var(--brand)", "--ps-color-text": "black" },
      styleRules: ".card { color: #333; }",
      browserSource: "function OptionTable() {}\nfetch('https://sales-quote.test/a2ui', { headers: { authorization: 'Bearer x' } })",
      bffConfig: { vars: { APP_CLIENT_SECRET: "x" } },
      theme: "classic",
    }, { store, frozen: deps.frozen, linkBase: "https://almanac.test", serviceHosts: ["sales-quote.test"] });
    const rules = r.findings.filter((f) => f.severity === "error").map((f) => f.rule).sort();
    expect(r.ok).toBe(false);
    expect(rules).toEqual(["hand-built-component", "locked-token", "platform-package-range", "raw-hex", "secret-in-browser", "secret-in-vars", "service-url-in-browser", "unknown-surface"]);
  });
});
