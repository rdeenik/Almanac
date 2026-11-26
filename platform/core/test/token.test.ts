import { describe, it, expect, beforeEach } from "vitest";
import { decodeJwt } from "jose";
import { Registry, handleTokenRequest } from "../src/index.js";
import { memorySql } from "../src/memory-sql.js";
import { loadSigningKey, generateSigningJwk, type SigningKey } from "@everpure/auth";

const ISS = "https://almanac.test";
let reg: Registry, key: SigningKey, partnerSecret: string, sandboxSecret: string;

const tokenReq = (id: string, secret: string, body: Record<string, string> = {}) =>
  new Request(`${ISS}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + btoa(`${id}:${secret}`) },
    body: new URLSearchParams({ grant_type: "client_credentials", ...body }),
  });
const call = (r: Request) => handleTokenRequest(r, { registry: reg, key, issuer: ISS });

beforeEach(async () => {
  reg = new Registry(memorySql());
  key ??= await loadSigningKey(JSON.stringify(await generateSigningJwk()));
  await reg.createClient({ id: "portal.partner", type: "app", name: null, persona: "partner", scopes: ["quote:read", "quote:write"], audiences: ["sales.quote"], sandbox: false, created_by: "t" }, "t");
  await reg.createClient({ id: "sandbox.x", type: "app", name: null, persona: "customer", scopes: ["quote:read"], audiences: ["sales.quote"], sandbox: true, created_by: "t" }, "t");
  partnerSecret = (await reg.issueCredential("app", "portal.partner", "t")).secret;
  sandboxSecret = (await reg.issueCredential("app", "sandbox.x", "t")).secret;
});

describe("POST /oauth/token", () => {
  it("issues an ES256 token with the client's fixed persona, scopes and audience", async () => {
    const res = await call(tokenReq("portal.partner", partnerSecret, { scope: "quote:read" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    expect(body.expires_in).toBe(900);
    const claims = decodeJwt(body.access_token);
    expect(claims).toMatchObject({ iss: ISS, sub: "app:portal.partner", persona: "partner", aud: ["sales.quote"], scope: "quote:read" });
    expect(claims.jti).toBeTruthy();
  });
  it("refuses a request for another persona", async () => {
    const res = await call(tokenReq("portal.partner", partnerSecret, { persona: "seller" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_request" });
  });
  it("refuses scopes the client wasn't granted (sandbox can't get write)", async () => {
    const res = await call(tokenReq("sandbox.x", sandboxSecret, { scope: "quote:write" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "invalid_scope" });
    const ok = await call(tokenReq("sandbox.x", sandboxSecret));
    expect(decodeJwt(((await ok.json()) as { access_token: string }).access_token)).toMatchObject({ persona: "customer", scope: "quote:read" });
  });
  it("rejects a bad secret, another client's secret, and secrets in the body", async () => {
    expect((await call(tokenReq("portal.partner", "app_wrong"))).status).toBe(401);
    expect((await call(tokenReq("portal.partner", sandboxSecret))).status).toBe(401);
    const r = new Request(`${ISS}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: `grant_type=client_credentials&client_id=portal.partner&client_secret=${partnerSecret}` });
    expect((await call(r)).status).toBe(400);
  });
  it("rejects revoked and suspended clients; rotation keeps the old secret for 24h", async () => {
    const { secret: fresh } = await reg.rotateCredential("app", "portal.partner", "t");
    expect((await call(tokenReq("portal.partner", partnerSecret))).status).toBe(200);
    expect((await call(tokenReq("portal.partner", fresh))).status).toBe(200);
    const creds = await reg.listCredentials("portal.partner");
    const old = creds.find((c) => c.prefix === partnerSecret.slice(0, 8))!;
    expect(Date.parse(old.expires_at) - Date.now()).toBeLessThanOrEqual(24 * 3600_000 + 1000);
    await reg.revokeCredential(old.id, "t");
    expect((await call(tokenReq("portal.partner", partnerSecret))).status).toBe(401);
    await reg.updateClient("portal.partner", { status: "suspended" }, "t");
    expect((await call(tokenReq("portal.partner", fresh))).status).toBe(401);
  });
  it("audits by prefix and never stores the secret", async () => {
    await call(tokenReq("portal.partner", partnerSecret));
    const audit = await reg.listAudit();
    expect(audit.some((a) => a.action === "token.issue" && a.actor === partnerSecret.slice(0, 8))).toBe(true);
    expect(JSON.stringify(audit)).not.toContain(partnerSecret);
    const raw = JSON.stringify(await reg.sql.all("SELECT * FROM credentials"));
    expect(raw).not.toContain(partnerSecret);
  });
});
