// Nothing on the registry is anonymous: who may call (principal.ts), and that every call is audited (middleware.ts).
import { describe, it, expect, beforeEach } from "vitest";
import { Hono } from "hono";
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from "jose";
import { generateSigningJwk, loadSigningKey, issueToken, accessIdentity } from "@purplestar/auth";
import { ALMANAC_SUBJECT, DESCRIBE_SCOPE } from "@purplestar/contracts";
import { Registry } from "@almanac/core";
import { memorySql } from "../../core/src/memory-sql.js";
import { requireCaller, type Vars } from "../src/middleware.js";
import type { Env } from "../src/env.js";

const ISS = "https://almanac.test";
type Mem = ReturnType<typeof memorySql>;

/** A D1Database over the in-memory SQLite the other tests use. */
const d1 = (sql: Mem) => ({
  prepare: (q: string) => ({
    bind: (...p: unknown[]) => ({
      all: async () => ({ results: await sql.all(q, ...p) }),
      first: async () => sql.first(q, ...p),
      run: async () => ({ meta: { changes: (await sql.run(q, ...p)).changes } }),
    }),
  }),
}) as unknown as D1Database;

let sql: Mem, reg: Registry, env: Env, signingJwk: string;
const secrets: Record<string, string> = {};

beforeEach(async () => {
  sql = memorySql();
  reg = new Registry(sql);
  signingJwk ??= JSON.stringify(await generateSigningJwk());
  env = { DB: d1(sql), PLATFORM_URL: ISS, ENVIRONMENT: "production", ALMANAC_SIGNING_KEY: signingJwk } as unknown as Env;
  await reg.createBuilder({ id: "ana", name: "Ana", email: "ana@example.com" }, "t");
  await reg.createBuilder({ id: "bo", name: "Bo", email: "bo@example.com" }, "t");
  secrets.ana = (await reg.issueCredential("builder", "ana", "t")).secret;
  secrets.bo = (await reg.issueCredential("builder", "bo", "t")).secret;
  await reg.setBuilderStatus("bo", "suspended", "t");
  await reg.createService({ id: "sales.quote", name: "Quote", owner_team: "CPQ", contact_email: "c@example.com", allowed_host: "q.test" }, "t");
  secrets.svc = (await reg.issueCredential("service_registration", "sales.quote", "t")).secret;
  await reg.createClient({ id: "my.app", type: "app", name: null, persona: "customer", scopes: ["quote:read"], audiences: ["sales.quote"], sandbox: true, created_by: "builder:ana" }, "t");
  secrets.app = (await reg.issueCredential("app", "my.app", "t")).secret;
});

function app() {
  const a = new Hono<{ Bindings: Env; Variables: Vars }>();
  a.use("/packages/*", requireCaller("download"));
  a.get("/packages/x.tgz", (c) => c.json({ who: c.var.principal }, 200, { "cache-control": "public, max-age=300" }));
  a.use("/api/*", requireCaller("api"));
  a.get("/api/v1/services", (c) => c.json({ who: c.var.principal }));
  a.post("/api/v1/resolve", (c) => c.json({ who: c.var.principal }));
  a.all("*", requireCaller("web"), (c) => c.text("page"));
  return a;
}
const get = (path: string, headers: Record<string, string> = {}, e: Env = env, host = ISS) => app().request(`${host}${path}`, { headers }, e);
const bearer = (s: string) => ({ authorization: `Bearer ${s}` });
const appToken = async (sub = "app:my.app", scopes = ["quote:read"]) =>
  (await issueToken(await loadSigningKey(signingJwk), ISS, { sub, persona: "customer", audiences: ["sales.quote"] }, scopes)).token;

describe("registry callers", () => {
  it("refuses anonymous downloads, API reads and page views", async () => {
    for (const path of ["/packages/x.tgz", "/api/v1/services"]) {
      const r = await get(path);
      expect(r.status, path).toBe(401);
      expect(r.headers.get("www-authenticate")).toContain("Bearer");
    }
    const page = await get("/services");
    expect(page.status).toBe(401);
    expect(await page.text()).toContain("Sign in to Almanac");
    expect(await reg.listAudit()).toEqual(expect.not.arrayContaining([expect.objectContaining({ action: "download" })]));
  });

  it("accepts a builder key, a registration key, a client secret and an access token, and audits each download", async () => {
    const cases: [Record<string, string>, string, string][] = [
      [bearer(secrets.ana), "builder:ana", "key"],
      [bearer(secrets.svc), "svc:sales.quote", "registration-key"],
      [bearer(secrets.app), "app:my.app", "secret"],
      [bearer(await appToken()), "app:my.app", "token"],
    ];
    for (const [h, actor, via] of cases) {
      const r = await get("/packages/x.tgz", h);
      expect(r.status, actor).toBe(200);
      expect(((await r.json()) as { who: { actor: string; via: string } }).who).toMatchObject({ actor, via });
      // A response that needed a credential is never stored in a shared cache.
      expect(r.headers.get("cache-control")).toBe("private, max-age=300");
    }
    const downloads = (await reg.listAudit()).filter((a) => a.action === "download");
    expect(downloads.map((a) => a.actor).sort()).toEqual(["app:my.app", "app:my.app", "builder:ana", "svc:sales.quote"]);
    expect(downloads.every((a) => a.subject === "/packages/x.tgz")).toBe(true);
  });

  it("refuses a suspended builder's key, a suspended app, a wrong secret and Almanac's discovery token", async () => {
    expect((await get("/packages/x.tgz", bearer(secrets.bo))).status).toBe(401);
    expect((await get("/packages/x.tgz", bearer("bld_" + "x".repeat(43)))).status).toBe(401);
    expect((await get("/packages/x.tgz", bearer("not-a-token"))).status).toBe(401);
    const discovery = await appToken(ALMANAC_SUBJECT, [DESCRIBE_SCOPE]);
    expect((await get("/packages/x.tgz", bearer(discovery))).status).toBe(401);
    const token = await appToken();
    await reg.updateClient("my.app", { status: "suspended" }, "t");
    expect((await get("/packages/x.tgz", bearer(token))).status).toBe(401);
    expect((await get("/packages/x.tgz", bearer(secrets.app))).status).toBe(401);
  });

  it("logs API reads and calls, and page views but not the site's scripts and styles", async () => {
    expect((await get("/api/v1/services", bearer(secrets.ana))).status).toBe(200);
    expect((await app().request(`${ISS}/api/v1/resolve`, { method: "POST", headers: bearer(secrets.ana) }, env)).status).toBe(200);
    const dev = { ...env, ENVIRONMENT: "development", DEV_BUILDER_EMAIL: "ana@example.com" } as Env;
    expect((await get("/services", {}, dev, "http://localhost:8787")).status).toBe(200);
    expect((await get("/assets/index.js", {}, dev, "http://localhost:8787")).status).toBe(200);
    const actions = (await reg.listAudit()).filter((a) => a.actor === "builder:ana" && a.action !== "credential.use").map((a) => `${a.action} ${a.subject}`);
    expect(actions.sort()).toEqual(["api.call /api/v1/resolve", "api.read /api/v1/services", "web.view /services"]);
  });

  it("a browser session reads but never writes; the local bypass needs development on localhost", async () => {
    const dev = { ...env, ENVIRONMENT: "development", DEV_BUILDER_EMAIL: "ana@example.com" } as Env;
    expect((await get("/api/v1/services", {}, dev, "http://localhost:8787")).status).toBe(200);
    expect((await app().request("http://localhost:8787/api/v1/resolve", { method: "POST" }, dev)).status).toBe(401);
    // Deployed host: no bypass, whatever the settings say.
    expect((await get("/api/v1/services", {}, dev)).status).toBe(401);
    // A suspended builder's email doesn't get in either.
    expect((await get("/api/v1/services", {}, { ...dev, DEV_BUILDER_EMAIL: "bo@example.com" } as Env, "http://localhost:8787")).status).toBe(401);
  });
});

describe("Access session cookie", () => {
  const TEAM = "https://team.cloudflareaccess.com";
  it("is read only when the caller allows it, and checked like the header", async () => {
    const { privateKey, publicKey } = await generateKeyPair("RS256");
    const getKey = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" }] });
    const jwt = await new SignJWT({ email: "ana@example.com" }).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(TEAM).setAudience("web-aud").setIssuedAt().setExpirationTime("5m").sign(privateKey);
    const req = new Request("https://almanac.test/api/v1/services", { headers: { cookie: `theme=dark; CF_Authorization=${jwt}` } });
    const s = { environment: "production", teamDomain: TEAM, aud: "web-aud", allowlist: "ana@example.com" };
    expect(await accessIdentity(req, s, getKey)).toMatchObject({ ok: false });
    expect(await accessIdentity(req, { ...s, cookie: true }, getKey)).toMatchObject({ ok: true, email: "ana@example.com" });
    expect(await accessIdentity(req, { ...s, cookie: true, aud: "other-app" }, getKey)).toMatchObject({ ok: false });
  });
});
