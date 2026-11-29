import { describe, it, expect, vi, afterEach } from "vitest";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { createPortalWorker, bffWriteGuard, MAX_BFF_BODY_BYTES, type PortalEnv } from "../worker/index.js";

const HOST = "https://seller-portal.example.workers.dev";
const TEAM = "https://team.cloudflareaccess.com";

/** A fake access token: the BFF only reads the claims; services verify it. */
const fakeToken = () => {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  return `${b64({ alg: "none" })}.${b64({ sub: "app:portal.seller", persona: "seller", scope: "quote:read quote:write demo:reset", aud: ["sales.quote"], exp: Math.floor(Date.now() / 1000) + 900 })}.x`;
};

function env(extra: Partial<PortalEnv> = {}) {
  const calls: { url: string; body: string }[] = [];
  const service = { fetch: vi.fn(async (r: Request) => { calls.push({ url: r.url, body: await r.text() }); return Response.json({ messages: [], quotes: [] }); }) };
  const e = {
    ASSETS: { fetch: async () => new Response("<html></html>", { headers: { "content-type": "text/html" } }) },
    ALMANAC: { fetch: async () => Response.json({ access_token: fakeToken() }) },
    SALES_QUOTE: service, SALES_AGENT: service,
    APP_ID: "portal.seller", APP_CLIENT_ID: "portal.seller", APP_CLIENT_SECRET: "test-only", TOKEN_ENDPOINT: "https://almanac.test/oauth/token",
    ENVIRONMENT: "production",
    ...extra,
  } as unknown as PortalEnv;
  return { e, calls };
}
const action = (name: string, context: object) => JSON.stringify({ version: "1.0", action: { name, surfaceId: "quote-Q-1042", sourceComponentId: "x", timestamp: new Date().toISOString(), context } });
const post = (e: PortalEnv, path: string, body: string, headers: Record<string, string> = {}, host = HOST) =>
  createPortalWorker().request(`${host}${path}`, { method: "POST", body, headers }, e);

afterEach(() => vi.unstubAllGlobals());

describe("BFF cross-site write protection", () => {
  it("refuses a text/plain POST from another site (the form-post attack) and never calls the service", async () => {
    const { e, calls } = env();
    const r = await post(e, "/bff/a2ui/sales.quote", action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: ["1000"] }),
      { "content-type": "text/plain", origin: "https://evil.example", "sec-fetch-site": "cross-site" });
    expect(r.status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("refuses JSON from another origin, and cross-site requests without an Origin", async () => {
    const { e, calls } = env();
    expect((await post(e, "/bff/a2ui/sales.quote", action("quote.open", { quoteId: "Q-1042" }), { "content-type": "application/json", origin: "https://evil.example" })).status).toBe(403);
    expect((await post(e, "/bff/a2ui/sales.quote", action("quote.open", { quoteId: "Q-1042" }), { "content-type": "application/json", "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post(e, "/bff/reset", "{}", { "content-type": "application/json", origin: "https://evil.example" })).status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("accepts same-origin JSON from the portal's own pages", async () => {
    const { e, calls } = env();
    const r = await post(e, "/bff/a2ui/sales.quote", action("quote.open", { quoteId: "Q-1042" }), { "content-type": "application/json; charset=utf-8", origin: HOST, "sec-fetch-site": "same-origin" });
    expect(r.status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  it("guard rules", () => {
    const req = (h: Record<string, string>) => new Request(`${HOST}/bff/x`, { method: "POST", headers: h });
    expect(bffWriteGuard(req({ "content-type": "application/json" }))).toBeNull();
    expect(bffWriteGuard(req({ "content-type": "application/x-www-form-urlencoded" }))).not.toBeNull();
    expect(bffWriteGuard(req({ "content-type": "application/json", "sec-fetch-site": "same-site" }))).toBeNull();
    expect(bffWriteGuard(req({ "content-type": "application/json", origin: "null" }))).not.toBeNull();
  });
});

describe("BFF body limit", () => {
  it("answers 413 for a body over 64 KB, by content-length and by bytes read", async () => {
    const { e, calls } = env();
    const big = action("quote.open", { quoteId: "Q-1042", pad: "x".repeat(MAX_BFF_BODY_BYTES) });
    const h = { "content-type": "application/json", origin: HOST };
    expect((await post(e, "/bff/a2ui/sales.quote", big, h)).status).toBe(413);
    // No content-length: a streamed body is counted as it is read.
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(big)); c.close(); } });
    const r = await createPortalWorker().request(`${HOST}/bff/a2ui/sales.quote`, { method: "POST", body: stream, headers: h, duplex: "half" } as RequestInit, e);
    expect(r.status).toBe(413);
    expect(calls).toHaveLength(0);
  });
});

describe("seller portal: Cloudflare Access on /bff/*", () => {
  const access = { ACCESS_REQUIRED: "true", ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: "aud-tag", ALLOWED_EMAILS: "seller@example.com" };

  it("without an Access login, /bff/* returns 403 and no seller session", async () => {
    const { e, calls } = env(access);
    const s = await createPortalWorker().request(`${HOST}/bff/session`, {}, e);
    expect(s.status).toBe(403);
    expect(JSON.stringify(await s.json())).not.toContain("seller\"");
    expect((await post(e, "/bff/reset", "{}", { "content-type": "application/json", origin: HOST })).status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it("fails closed when Access isn't configured", async () => {
    const { e } = env({ ACCESS_REQUIRED: "true" });
    const r = await createPortalWorker().request(`${HOST}/bff/session`, { headers: { "cf-access-jwt-assertion": "x.y.z" } }, e);
    expect(r.status).toBe(403);
  });

  it("accepts a valid Access JWT for an allowlisted email, and refuses other emails and forged tokens", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
    vi.stubGlobal("fetch", vi.fn(async (u: string | URL | Request) => (String(u instanceof Request ? u.url : u) === `${TEAM}/cdn-cgi/access/certs` ? Response.json({ keys: [jwk] }) : new Response(null, { status: 404 }))));
    const jwt = (email: string) => new SignJWT({ email }).setProtectedHeader({ alg: "RS256", kid: "k1" }).setIssuer(TEAM).setAudience("aud-tag").setIssuedAt().setExpirationTime("5m").sign(privateKey);
    const { e } = env(access);
    const ok = await createPortalWorker().request(`${HOST}/bff/session`, { headers: { "cf-access-jwt-assertion": await jwt("seller@example.com") } }, e);
    expect(ok.status).toBe(200);
    expect((await ok.json()).persona).toBe("seller");
    expect((await createPortalWorker().request(`${HOST}/bff/session`, { headers: { "cf-access-jwt-assertion": await jwt("someone@else.com") } }, e)).status).toBe(403);
    const forged = (await jwt("seller@example.com")).replace(/\.[^.]+$/, ".AAAA");
    expect((await createPortalWorker().request(`${HOST}/bff/session`, { headers: { "cf-access-jwt-assertion": forged } }, e)).status).toBe(403);
  });

  it("the dev bypass works only in development on localhost", async () => {
    const dev = { ...access, ENVIRONMENT: "development", DEV_ACCESS_EMAIL: "dev@localhost" };
    expect((await createPortalWorker().request("http://localhost:8802/bff/session", {}, env(dev).e)).status).toBe(200);
    expect((await createPortalWorker().request(`${HOST}/bff/session`, {}, env(dev).e)).status).toBe(403);
    expect((await createPortalWorker().request("http://localhost:8802/bff/session", {}, env({ ...dev, ENVIRONMENT: "production" }).e)).status).toBe(403);
  });

  it("the deployed seller config requires Access and has no dev bypass", async () => {
    const { readFileSync } = await import("node:fs");
    const cfg = readFileSync(new URL("../../seller-portal/wrangler.jsonc", import.meta.url), "utf8");
    expect(cfg).toMatch(/"ACCESS_REQUIRED":\s*"true"/);
    expect(cfg).toMatch(/"ENVIRONMENT":\s*"production"/);
    expect(cfg).not.toContain("DEV_ACCESS_EMAIL");
  });

  it("the partner portal doesn't require Access", async () => {
    const { e } = env({ ACCESS_REQUIRED: undefined });
    expect((await createPortalWorker().request(`${HOST}/bff/session`, {}, e)).status).toBe(200);
  });
});
