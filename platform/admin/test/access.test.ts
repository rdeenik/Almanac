import { describe, it, expect } from "vitest";
import { SignJWT, generateKeyPair, exportJWK, createLocalJWKSet } from "jose";
import { readFileSync } from "node:fs";
import { adminIdentity, devBypassActive } from "../src/access.js";

const TEAM = "https://purplestar-test.cloudflareaccess.com";
const AUD = "aud-123";
const deployed = { ENVIRONMENT: "production", ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD, ADMIN_EMAILS: " Admin@Example.com , other@example.com", DEV_ADMIN_EMAIL: "dev@localhost" };
const url = "https://almanac-admin.example.workers.dev/services";

async function keys() {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
  return { privateKey, getKey: createLocalJWKSet({ keys: [jwk] }) };
}
const sign = (pk: CryptoKey, claims: Record<string, unknown>, aud = AUD, iss = TEAM) =>
  new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime("5m").sign(pk);

describe("admin access", () => {
  it("dev bypass is off in the deployed configuration", async () => {
    const cfg = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
    expect(cfg).toContain('"ENVIRONMENT": "production"');
    expect(cfg).not.toContain("DEV_ADMIN_EMAIL");
    expect(devBypassActive(deployed, new URL(url))).toBe(false);
    // Even with ENVIRONMENT=development, a non-localhost host never bypasses.
    expect(devBypassActive({ ...deployed, ENVIRONMENT: "development" }, new URL(url))).toBe(false);
    const r = await adminIdentity(new Request(url), deployed);
    expect(r).toMatchObject({ ok: false, status: 403 });
  });
  it("dev bypass works only for wrangler dev on localhost", async () => {
    const r = await adminIdentity(new Request("http://localhost:8788/"), { ...deployed, ENVIRONMENT: "development" });
    expect(r).toMatchObject({ ok: true, via: "dev-bypass" });
  });
  it("403 without an Access JWT, and with an invalid one", async () => {
    const { getKey } = await keys();
    expect(await adminIdentity(new Request(url), deployed, getKey)).toMatchObject({ ok: false, status: 403 });
    const bad = new Request(url, { headers: { "cf-access-jwt-assertion": "not.a.jwt" } });
    expect(await adminIdentity(bad, deployed, getKey)).toMatchObject({ ok: false, status: 403 });
  });
  it("403 for the wrong audience, issuer or signing key", async () => {
    const { privateKey, getKey } = await keys();
    const other = await keys();
    for (const t of [await sign(privateKey, { email: "admin@example.com" }, "other-aud"), await sign(privateKey, { email: "admin@example.com" }, AUD, "https://evil.cloudflareaccess.com"), await sign(other.privateKey, { email: "admin@example.com" })]) {
      expect(await adminIdentity(new Request(url, { headers: { "cf-access-jwt-assertion": t } }), deployed, getKey)).toMatchObject({ ok: false, status: 403 });
    }
  });
  it("403 naming the account when not allowlisted; ok when allowlisted (case-insensitive, trimmed)", async () => {
    const { privateKey, getKey } = await keys();
    const no = await adminIdentity(new Request(url, { headers: { "cf-access-jwt-assertion": await sign(privateKey, { email: "intruder@example.com" }) } }), deployed, getKey);
    expect(no).toMatchObject({ ok: false, status: 403, email: "intruder@example.com" });
    const yes = await adminIdentity(new Request(url, { headers: { "cf-access-jwt-assertion": await sign(privateKey, { email: "ADMIN@example.com" }) } }), deployed, getKey);
    expect(yes).toMatchObject({ ok: true, email: "admin@example.com", via: "access" });
  });
});

describe("admin CSRF check", async () => {
  const { sameOrigin } = await import("../src/index.js");
  const req = (h: Record<string, string>) => new Request("https://almanac-admin.example.workers.dev/services", { method: "POST", headers: h });
  it("accepts the admin's own origin", () => expect(sameOrigin(req({ origin: "https://almanac-admin.example.workers.dev" }))).toBe(true));
  it("accepts Origin: null only with Sec-Fetch-Site same-origin", () => {
    expect(sameOrigin(req({ origin: "null", "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(sameOrigin(req({ origin: "null" }))).toBe(false);
    expect(sameOrigin(req({ origin: "null", "sec-fetch-site": "cross-site" }))).toBe(false);
  });
  it("refuses other origins, malformed origins and no headers", () => {
    expect(sameOrigin(req({ origin: "https://evil.example" }))).toBe(false);
    expect(sameOrigin(req({ origin: "not a url" }))).toBe(false);
    expect(sameOrigin(req({}))).toBe(false);
  });
});
