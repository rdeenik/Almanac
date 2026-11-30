import { describe, it, expect, beforeEach } from "vitest";
import { SignJWT } from "jose";
import { generateSecret, hashSecret, parseBasicAuth, issueToken, loadSigningKey, generateSigningJwk, verifyToken, JwksCache, type SigningKey } from "../src/index.js";

const ISS = "https://almanac.test";
const JWKS_URL = `${ISS}/.well-known/jwks.json`;
let key: SigningKey;
let other: SigningKey;
const fetcherFor = (k: SigningKey) => async () => new Response(JSON.stringify({ keys: [k.publicJwk] }));
const req = (token?: string) => new Request("https://svc.test/a2ui", { headers: token ? { authorization: `Bearer ${token}` } : {} });
const client = { sub: "app:portal.partner", persona: "partner" as const, audiences: ["sales.quote"] };
const opts = (extra: Record<string, unknown> = {}) => ({ issuer: ISS, jwksUrl: JWKS_URL, audience: "sales.quote", fetcher: fetcherFor(key), ...extra });

beforeEach(async () => {
  JwksCache.clear();
  key ??= await loadSigningKey(JSON.stringify(await generateSigningJwk()));
  other ??= await loadSigningKey(JSON.stringify(await generateSigningJwk()));
});

describe("secrets", () => {
  it("generates prefixed 32-byte base64url secrets and hashes them", async () => {
    const s = generateSecret("app");
    expect(s).toMatch(/^app_[A-Za-z0-9_-]{43}$/);
    expect(await hashSecret(s)).toMatch(/^[0-9a-f]{64}$/);
    expect(generateSecret("app")).not.toBe(s);
  });
  it("parses HTTP Basic", () => {
    expect(parseBasicAuth("Basic " + btoa("portal.partner:app_x"))).toEqual({ id: "portal.partner", secret: "app_x" });
    expect(parseBasicAuth("Bearer x")).toBeNull();
  });
});

describe("verifyToken", () => {
  it("accepts a valid token and returns claims", async () => {
    const { token } = await issueToken(key, ISS, client, ["quote:read"]);
    const r = await verifyToken(req(token), opts({ requiredScope: "quote:read" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.claims.persona).toBe("partner");
  });
  it("401 when missing", async () => {
    expect(await verifyToken(req(), opts())).toMatchObject({ ok: false, status: 401 });
  });
  it("401 when expired", async () => {
    const { token } = await issueToken(key, ISS, client, ["quote:read"], { now: Date.now() - 3600_000 });
    expect(await verifyToken(req(token), opts())).toMatchObject({ ok: false, status: 401, description: "Token expired" });
  });
  it("401 for the wrong audience", async () => {
    const { token } = await issueToken(key, ISS, { ...client, audiences: ["sales.agent"] }, ["quote:read"]);
    expect(await verifyToken(req(token), opts())).toMatchObject({ ok: false, status: 401 });
  });
  it("401 for the wrong issuer", async () => {
    const { token } = await issueToken(key, "https://evil.test", client, ["quote:read"]);
    expect(await verifyToken(req(token), opts())).toMatchObject({ ok: false, status: 401 });
  });
  it("401 for an unknown kid", async () => {
    const { token } = await issueToken(other, ISS, client, ["quote:read"]);
    expect(await verifyToken(req(token), opts())).toMatchObject({ ok: false, status: 401, description: "Unknown signing key" });
  });
  it("403 for a missing scope", async () => {
    const { token } = await issueToken(key, ISS, client, ["quote:read"]);
    expect(await verifyToken(req(token), opts({ requiredScope: "quote:write" }))).toMatchObject({ ok: false, status: 403 });
  });
  it("401 for a tampered signature or payload", async () => {
    const { token } = await issueToken(key, ISS, client, ["quote:read"]);
    const [h, p, s] = token.split(".");
    const forged = JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/")));
    forged.persona = "seller";
    const p2 = btoa(JSON.stringify(forged)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await verifyToken(req(`${h}.${p2}.${s}`), opts())).toMatchObject({ ok: false, status: 401 });
    const s2 = (s[0] === "A" ? "B" : "A") + s.slice(1);
    expect(await verifyToken(req(`${h}.${p}.${s2}`), opts())).toMatchObject({ ok: false, status: 401 });
  });
  it("rejects a token signed by another key with a reused kid", async () => {
    const t = await new SignJWT({ scope: "quote:read", persona: "seller" })
      .setProtectedHeader({ alg: "ES256", kid: key.kid })
      .setIssuer(ISS).setSubject("app:x").setAudience(["sales.quote"]).setIssuedAt().setExpirationTime("5m").setJti("j")
      .sign(other.privateKey);
    expect(await verifyToken(req(t), opts())).toMatchObject({ ok: false, status: 401 });
  });
  it("keeps verifying from cached keys when the issuer is down", async () => {
    const { token } = await issueToken(key, ISS, client, ["quote:read"]);
    expect((await verifyToken(req(token), opts())).ok).toBe(true);
    const down = async () => { throw new Error("issuer down"); };
    expect((await verifyToken(req(token), opts({ fetcher: down }))).ok).toBe(true);
  });
});

describe("share tokens (capability links)", async () => {
  const { signShareToken, verifyShareToken, SHARE_TOKEN_TTL_SECONDS } = await import("../src/share.js");
  const secret = "s".repeat(32) + "-share-secret";
  const now = 1_800_000_000;
  it("verifies only the subject, purpose and secret it was signed for, until it expires", async () => {
    const t = await signShareToken(secret, "proposal", "Q-1042", now);
    expect(await verifyShareToken(secret, "proposal", "Q-1042", t, now + 10)).toBe(true);
    expect(await verifyShareToken(secret, "proposal", "Q-1043", t, now + 10)).toBe(false);
    expect(await verifyShareToken(secret, "quote", "Q-1042", t, now + 10)).toBe(false);
    expect(await verifyShareToken(secret + "x", "proposal", "Q-1042", t, now + 10)).toBe(false);
    expect(await verifyShareToken(secret, "proposal", "Q-1042", t, now + SHARE_TOKEN_TTL_SECONDS + 1)).toBe(false);
  });
  it("rejects tampering, malformed and missing tokens", async () => {
    const t = await signShareToken(secret, "proposal", "Q-1042", now);
    const [exp, sig] = t.split(".");
    expect(await verifyShareToken(secret, "proposal", "Q-1042", `${Number(exp) + 86400}.${sig}`, now)).toBe(false);
    expect(await verifyShareToken(secret, "proposal", "Q-1042", `${exp}.${sig.slice(0, -1)}A`, now)).toBe(false);
    for (const bad of [undefined, null, "", "abc", `${exp}`, `${exp}.`, `x.${sig}`, "1".repeat(300)]) expect(await verifyShareToken(secret, "proposal", "Q-1042", bad as never, now)).toBe(false);
    expect(await verifyShareToken("", "proposal", "Q-1042", t, now)).toBe(false);
  });
  it("needs a secret of at least 32 characters to sign", async () => {
    await expect(signShareToken("short", "proposal", "Q-1042", now)).rejects.toThrow();
  });
});
