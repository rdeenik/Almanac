// Checks against the deployed Workers (section 14 security checks plus public URLs).
// Optional: ALMANAC_BUILDER_KEY in the environment enables the MCP write-tool and sandbox checks. Prints no secret.
import { readFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { root, check, done } from "./lib.mjs";

const platform = JSON.parse(readFileSync(`${root}/almanac.config.json`, "utf8")).platformUrl.replace(/\/$/, "");
const sub = new URL(platform).hostname.replace(/^almanac-registry\./, "");
const U = {
  almanac: platform, admin: `https://almanac-admin.${sub}`, quote: `https://sales-quote.${sub}`, agent: `https://sales-agent.${sub}`,
  partner: `https://partner-portal.${sub}`, seller: `https://seller-portal.${sub}`,
};
const builderKey = process.env.ALMANAC_BUILDER_KEY;
const get = (u, init) => fetch(u, { redirect: "manual", ...init });
const json = async (u, init) => { const r = await get(u, init); return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) }; };
const action = (name, context, surfaceId = "quote-Q-1042") => JSON.stringify({ version: "1.0", action: { name, surfaceId, sourceComponentId: "live", timestamp: new Date().toISOString(), context } });

// ---- public URLs ----
for (const [name, url] of [["registry", `${U.almanac}/health`], ["quote", `${U.quote}/health`], ["agent", `${U.agent}/health`], ["partner portal", `${U.partner}/`], ["seller portal", `${U.seller}/`]]) {
  check(`${name} is up`, (await get(url)).status === 200, url);
}
for (const p of ["/", "/services", "/components", "/design", "/packages", "/skills", "/schemas/service/v1.json", "/.well-known/jwks.json", "/.well-known/oauth-authorization-server", "/a2ui/catalogs/sales/v1/catalog.json", "/packages/everpure-a2ui-react/index.json", "/skills/build-with-everpure-services/SKILL.md"]) {
  check(`registry ${p}`, (await get(U.almanac + p)).status === 200);
}
const jwks = (await json(`${U.almanac}/.well-known/jwks.json`)).body;
check("JWKS publishes only public keys", jwks.keys.length >= 1 && jwks.keys.every((k) => !("d" in k)));

// ---- registration and health ----
const services = (await json(`${U.almanac}/api/v1/services`)).body.services;
for (const id of ["sales.quote", "sales.agent"]) {
  const s = services.find((x) => x.id === id);
  check(`${id} is registered`, !!s, s ? `version ${s.version}` : "not listed");
  const d = (await json(`${U.almanac}/api/v1/services/${id}`)).body;
  check(`${id} is healthy`, d?.health?.ok === true, d?.health ? `checked ${d.health.checkedAt}` : "no health yet (open its page once and retry)");
}

// ---- service token checks ----
const noToken = await get(`${U.quote}/a2ui`, { method: "POST", headers: { "content-type": "application/json" }, body: action("quote.open", { quoteId: "Q-1042" }) });
check("service request with no token: 401", noToken.status === 401);
const header = Buffer.from(JSON.stringify({ alg: "ES256", kid: jwks.keys[0].kid, typ: "at+jwt" })).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const payload = (claims) => Buffer.from(JSON.stringify({ iss: platform, sub: "app:portal.seller", aud: ["sales.quote"], scope: "quote:read quote:write", persona: "seller", iat: now, exp: now + 600, jti: "x", ...claims })).toString("base64url");
const forged = `${header}.${payload({})}.${Buffer.alloc(64, 1).toString("base64url")}`;
const tampered = await get(`${U.quote}/a2ui`, { method: "POST", headers: { authorization: `Bearer ${forged}`, "content-type": "application/json" }, body: action("quote.open", { quoteId: "Q-1042" }) });
check("service request with a tampered token: 401", tampered.status === 401);
const expired = `${header}.${payload({ iat: now - 3600, exp: now - 1800 })}.${Buffer.alloc(64, 2).toString("base64url")}`;
check("service request with an expired (and unsigned) token: 401", (await get(`${U.quote}/a2ui`, { method: "POST", headers: { authorization: `Bearer ${expired}`, "content-type": "application/json" }, body: action("quote.open", { quoteId: "Q-1042" }) })).status === 401);

// ---- CORS ----
for (const [name, base] of [["quote", U.quote], ["agent", U.agent]]) {
  const pre = await get(`${base}/a2ui`, { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
  const h = await get(`${base}/health`, { headers: { origin: "https://evil.example" } });
  check(`${name} sends no CORS headers`, !pre.headers.get("access-control-allow-origin") && !h.headers.get("access-control-allow-origin"));
}

// ---- portals: forged persona header, bundles ----
const partnerOpen = await get(`${U.partner}/bff/a2ui/sales.quote`, { method: "POST", headers: { "content-type": "application/json", "x-demo-persona": "seller", persona: "seller" }, body: action("quote.open", { quoteId: "Q-1042", step: 1 }) });
const partnerText = await partnerOpen.text();
check("partner portal works and a forged persona header has no effect", partnerOpen.status === 200 && !/margin|discount/i.test(partnerText), String(partnerOpen.status));
const sellerOpen = await get(`${U.seller}/bff/a2ui/sales.quote`, { method: "POST", headers: { "content-type": "application/json" }, body: action("quote.open", { quoteId: "Q-1042", step: 1 }) });
check("seller portal sees margin for the same quote", sellerOpen.status === 200 && /margin/i.test(await sellerOpen.text()));
for (const [name, base] of [["partner", U.partner], ["seller", U.seller]]) {
  const session = (await json(`${base}/bff/session`)).body;
  check(`${name} portal token has persona ${name}`, session?.persona === name);
  const html = await (await get(`${base}/`)).text();
  const scripts = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  // Catalog IDs (almanac-registry…/a2ui/catalogs/…) are names the renderer matches on; any other registry URL is flagged.
  let bundle = "";
  for (const s of scripts) bundle += await (await get(base + s)).text();
  const bad = [/sales-quote\./, /sales-agent\./, /almanac-registry\.[a-z0-9.-]+\/(?!a2ui\/catalogs\/)/, /\/oauth\/token/, /\b(app|svc|bld)_[A-Za-z0-9_-]{20,}/, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./].filter((re) => re.test(bundle));
  check(`${name} browser bundle has no service URLs, tokens or secrets`, scripts.length > 0 && bad.length === 0, bad.map(String).join(" "));
}

// ---- MCP ----
const mcp = async (key) => {
  const c = new Client({ name: "almanac-live", version: "1.0.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${U.almanac}/mcp`), key ? { requestInit: { headers: { authorization: `Bearer ${key}` } } } : {}));
  return c;
};
const anon = await mcp();
const tools = (await anon.listTools()).tools.map((t) => t.name);
check("MCP without a builder key exposes only read tools", tools.length === 9 && !tools.includes("create_sandbox_app"), tools.join(","));
await anon.close();
if (builderKey) {
  const b = await mcp(builderKey);
  check("MCP with the builder key adds write tools", (await b.listTools()).tools.some((t) => t.name === "create_sandbox_app"));
  const sb = JSON.parse((await b.callTool({ name: "create_sandbox_app", arguments: { appName: `live check ${Date.now()}`, services: ["sales.quote"] } })).content[0].text);
  const tok = async (extra) => (await get(`${U.almanac}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(`${sb.clientId}:${sb.clientSecret}`).toString("base64") }, body: new URLSearchParams({ grant_type: "client_credentials", ...extra }) }));
  check("sandbox app can't get the seller persona", (await tok({ persona: "seller" })).status >= 400);
  check("sandbox app can't get write scopes", (await tok({ scope: "quote:write" })).status >= 400);
  const t = await (await tok({})).json();
  const other = await get(`${U.agent}/a2ui`, { method: "POST", headers: { authorization: `Bearer ${t.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ text: "help" }) });
  check("a token for another audience is rejected", other.status === 401 || other.status === 403, String(other.status));
  await b.close();
} else {
  console.log("SKIP  MCP write tools and sandbox checks (set ALMANAC_BUILDER_KEY to run them)");
}

// ---- admin ----
const adminPage = await get(`${U.admin}/services`);
const adminApi = await get(`${U.admin}/api/clients`);
const behindAccess = (r) => r.status === 403 || ((r.status === 302 || r.status === 303) && /cloudflareaccess\.com/.test(r.headers.get("location") ?? ""));
check("admin pages need Cloudflare Access", behindAccess(adminPage), `${adminPage.status} ${adminPage.headers.get("location") ?? ""}`.slice(0, 120));
check("admin API needs Cloudflare Access", behindAccess(adminApi), String(adminApi.status));
const forgedAccess = await get(`${U.admin}/services`, { headers: { "cf-access-jwt-assertion": forged } });
check("a forged Access JWT doesn't open the admin", behindAccess(forgedAccess));

done();
