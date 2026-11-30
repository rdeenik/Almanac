// Checks against the deployed Workers (section 14 security checks plus public URLs).
// Optional: ALMANAC_BUILDER_KEY in the environment enables the MCP write-tool and sandbox checks. Prints no secret.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { root, check, done } from "./lib.mjs";

const platform = JSON.parse(readFileSync(`${root}/almanac.config.json`, "utf8")).platformUrl.replace(/\/$/, "");
const sub = new URL(platform).hostname.replace(/^almanac-registry\./, "");
const U = {
  almanac: platform, admin: `https://almanac-admin.${sub}`, quote: `https://sales-quote.${sub}`, agent: `https://sales-agent.${sub}`,
  partner: `https://partner-portal.${sub}`, seller: `https://seller-portal.${sub}`, tco: `https://sales-tco.${sub}`, proposal: `https://sales-proposal.${sub}`, proposalPortal: `https://proposal-portal.${sub}`,
};
const builderKey = process.env.ALMANAC_BUILDER_KEY;
const get = (u, init) => fetch(u, { redirect: "manual", ...init });
const json = async (u, init) => { const r = await get(u, init); return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) }; };
const action = (name, context, surfaceId = "quote-Q-1042") => JSON.stringify({ version: "1.0", action: { name, surfaceId, sourceComponentId: "live", timestamp: new Date().toISOString(), context } });

// ---- public URLs ----
for (const [name, url] of [["registry", `${U.almanac}/health`], ["quote", `${U.quote}/health`], ["agent", `${U.agent}/health`], ["partner portal", `${U.partner}/`]]) {
  check(`${name} is up`, (await get(url)).status === 200, url);
}
for (const p of ["/", "/services", "/components", "/design", "/packages", "/skills", "/schemas/service/v1.json", "/.well-known/jwks.json", "/.well-known/oauth-authorization-server", "/a2ui/catalogs/sales/v1/catalog.json", "/packages/purplestar-a2ui-react/index.json", "/skills/build-with-purplestar-services/SKILL.md"]) {
  check(`registry ${p}`, (await get(U.almanac + p)).status === 200);
}
const jwks = (await json(`${U.almanac}/.well-known/jwks.json`)).body;
check("JWKS publishes only public keys", jwks.keys.length >= 1 && jwks.keys.every((k) => !("d" in k)));

// ---- registration and health ----
const services = (await json(`${U.almanac}/api/v1/services`)).body.services;
for (const id of ["sales.quote", "sales.agent", "sales.tco", "sales.proposal"]) {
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
for (const [name, base] of [["quote", U.quote], ["agent", U.agent], ["tco", U.tco], ["proposal", U.proposal]]) {
  const pre = await get(`${base}/a2ui`, { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
  const h = await get(`${base}/health`, { headers: { origin: "https://evil.example" } });
  check(`${name} sends no CORS headers`, !pre.headers.get("access-control-allow-origin") && !h.headers.get("access-control-allow-origin"));
}

// ---- portals: forged persona header, bundles ----
const PARTNER_ORIGIN = { "content-type": "application/json", origin: U.partner };
const partnerOpen = await get(`${U.partner}/bff/a2ui/sales.quote`, { method: "POST", headers: { ...PARTNER_ORIGIN, "x-demo-persona": "seller", persona: "seller" }, body: action("quote.open", { quoteId: "Q-1042", step: 1 }) });
const partnerText = await partnerOpen.text();
check("partner portal works without a login, and a forged persona header has no effect", partnerOpen.status === 200 && !/margin|discount/i.test(partnerText), String(partnerOpen.status));
check("partner portal token has persona partner", (await json(`${U.partner}/bff/session`)).body?.persona === "partner");
// The seller BFF is behind Access now; the persona rule is checked on the service's own example payloads,
// which are generated by the same rendering code.
const ex = async (n) => JSON.stringify((await json(`${U.quote}/examples/${n}.json`)).body ?? "").toLowerCase();
const [sellerEx, partnerEx] = [await ex("quote-builder-step3-seller"), await ex("quote-builder-step3-partner")];
check("seller payloads carry margin, partner payloads for the same quote don't", sellerEx.includes("margin") && !partnerEx.includes("margin") && !partnerEx.includes("discount"));
const BAD = [/sales-quote\./, /sales-agent\./, /sales-tco\./, /sales-proposal\./, /almanac-registry\.[a-z0-9.-]+\/(?!a2ui\/catalogs\/)/, /\/oauth\/token/, /\b(app|svc|bld)_[A-Za-z0-9_-]{20,}/, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./];
{
  const html = await (await get(`${U.partner}/`)).text();
  const scripts = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
  // Catalog IDs (almanac-registry…/a2ui/catalogs/…) are names the renderer matches on; any other registry URL is flagged.
  let bundle = "";
  for (const s of scripts) bundle += await (await get(U.partner + s)).text();
  const bad = BAD.filter((re) => re.test(bundle));
  check("partner browser bundle has no service URLs, tokens or secrets", scripts.length > 0 && bad.length === 0, bad.map(String).join(" "));
}
{
  // The seller bundle is behind Access; check this commit's build output instead (same source as the deploy).
  const dir = `${root}/portals/seller-portal/dist/assets`;
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".js")) : [];
  const bundle = files.map((f) => readFileSync(`${dir}/${f}`, "utf8")).join("");
  const bad = BAD.filter((re) => re.test(bundle));
  check("seller browser bundle (local build) has no service URLs, tokens or secrets", files.length > 0 && bad.length === 0, files.length ? bad.map(String).join(" ") : "run npm run build:seller first");
}

// ---- section 2: cross-site writes, seller login, size limits ----
const capacityOf = async () => {
  const r = await (await get(`${U.partner}/bff/a2ui/sales.quote`, { method: "POST", headers: PARTNER_ORIGIN, body: action("quote.open", { quoteId: "Q-1042", step: 1 }) })).json().catch(() => null);
  const c = r?.messages?.find((m) => m.updateDataModel)?.updateDataModel?.value?.form?.capacity;
  return c === undefined ? undefined : String(Array.isArray(c) ? c[0] : c);
};
const before = await capacityOf();
for (const [name, base] of [["partner", U.partner], ["seller", U.seller]]) {
  const r = await get(`${base}/bff/a2ui/sales.quote`, { method: "POST", headers: { "content-type": "text/plain", origin: "https://evil.example", "sec-fetch-site": "cross-site" }, body: action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: before === "1000" ? 100 : 1000 }) });
  check(`${name} portal refuses a cross-site text/plain POST`, r.status === 403 || ((r.status === 302 || r.status === 303) && /cloudflareaccess\.com/.test(r.headers.get("location") ?? "")), String(r.status));
}
check("…and the quote didn't change", before !== undefined && (await capacityOf()) === before, `capacity ${before}`);
const sellerPage = await get(`${U.seller}/`);
check("seller portal without a login redirects to Cloudflare Access", (sellerPage.status === 302 || sellerPage.status === 303) && /cloudflareaccess\.com/.test(sellerPage.headers.get("location") ?? ""), String(sellerPage.status));
const sellerSession = await get(`${U.seller}/bff/session`);
const sellerSessionText = await sellerSession.text();
check("seller /bff/session doesn't return the seller session without a login", sellerSession.status !== 200 && !/"persona"\s*:\s*"seller"/.test(sellerSessionText), String(sellerSession.status));
const big = action("quote.open", { quoteId: "Q-1042", pad: "x".repeat(70 * 1024) });
check("partner BFF: an oversized body gets 413", (await get(`${U.partner}/bff/a2ui/sales.quote`, { method: "POST", headers: PARTNER_ORIGIN, body: big })).status === 413);
for (const [name, base] of [["quote", U.quote], ["agent", U.agent], ["tco", U.tco], ["proposal", U.proposal]]) {
  check(`${name} service: an oversized body gets 413`, (await get(`${base}/a2ui`, { method: "POST", headers: { "content-type": "application/json" }, body: big })).status === 413);
  check(`${name} service: no token and an invalid body still gets 401`, (await get(`${base}/a2ui`, { method: "POST", headers: { "content-type": "application/json" }, body: "{\"nonsense\":" })).status === 401);
}

// ---- sales/v2 flow, TCO and the proposal page (through the public partner BFF) ----
{
  const open = await (await get(`${U.partner}/bff/a2ui/sales.quote`, { method: "POST", headers: PARTNER_ORIGIN, body: action("quote.open", { quoteId: "Q-1042", step: 2 }) })).json().catch(() => null);
  check("quote surface is on catalog sales/v2", /\/a2ui\/catalogs\/sales\/v2\/catalog\.json$/.test(open?.messages?.[0]?.createSurface?.catalogId ?? ""));
  const tcoRes = await get(`${U.partner}/bff/a2ui/sales.tco`, { method: "POST", headers: PARTNER_ORIGIN, body: action("tco.open", { quoteId: "Q-1042" }, "tco-Q-1042") });
  const tcoText = await tcoRes.text();
  check("partner portal opens the TCO comparison, without margin or discount", tcoRes.status === 200 && /5-year TCO/.test(tcoText) && !/margin|discount/i.test(tcoText), `${tcoRes.status} (needs tco:read and audience sales.tco on portal.partner)`);
  const pRes = await get(`${U.partner}/bff/a2ui/sales.proposal`, { method: "POST", headers: PARTNER_ORIGIN, body: action("proposal.open", { quoteId: "Q-1042" }, "proposal-Q-1042") });
  const pText = await pRes.text();
  check("proposal page shows customer prices only (no partner price, discount, margin or picker)", pRes.status === 200 && /Your price/.test(pText) && !/margin|discount|partner|compare against/i.test(pText), `${pRes.status} (needs the proposal service set up, docs/SETUP.md 8b)`);

  // The customer proposal portal: Create proposal returns a signed link; the link opens, a bare or altered one doesn't.
  const created = await (await get(`${U.partner}/bff/a2ui/sales.proposal`, { method: "POST", headers: PARTNER_ORIGIN, body: action("proposal.create", { quoteId: "Q-1042" }) })).json().catch(() => null);
  const link = created?.outcomes?.[0]?.url ?? "";
  check("proposal.create returns a signed proposal-portal link", new RegExp(`^${U.proposalPortal.replace(/\./g, "\\.")}/proposals/Q-1042\\?t=\\d+\\.[A-Za-z0-9_-]{43}$`).test(link), link ? "unexpected link shape" : JSON.stringify(created)?.slice(0, 160));
  if (link) {
    const page = await get(link);
    const html = await page.text();
    const words = html.toLowerCase().replace(/margin(-[a-z]+)?:/g, "");
    check("the proposal link opens the customer page, customer prices only", page.status === 200 && /Your investment/.test(html) && !/discount|partner|margin|123,480/.test(words), String(page.status));
    check("the proposal page sends no-referrer and no-store", page.headers.get("referrer-policy") === "no-referrer" && /no-store/.test(page.headers.get("cache-control") ?? ""));
    check("a proposal link without its token is a 404", (await get(link.split("?")[0])).status === 404);
    check("a proposal token for another quote is a 404", (await get(link.replace("/Q-1042?", "/Q-1043?"))).status === 404);
  }
}

// ---- MCP ----
const mcp = async (key) => {
  const c = new Client({ name: "almanac-live", version: "1.0.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(`${U.almanac}/mcp`), key ? { requestInit: { headers: { authorization: `Bearer ${key}` } } } : {}));
  return c;
};
// Every MCP call needs a signed-in builder (OAuth) or a builder key: an anonymous one gets 401 and the sign-in pointer.
const anonMcp = await get(`${U.almanac}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
const challenge = anonMcp.headers.get("www-authenticate") ?? "";
check("MCP without sign-in is refused, pointing to the sign-in", anonMcp.status === 401 && /resource_metadata="[^"]+\/\.well-known\/oauth-protected-resource\/mcp"/.test(challenge), `${anonMcp.status} ${challenge.slice(0, 120)}`);
const prm = await (await get(`${U.almanac}/.well-known/oauth-protected-resource/mcp`)).json().catch(() => null);
check("MCP protected-resource metadata names Almanac as the authorization server", prm?.resource === `${U.almanac}/mcp` && prm?.authorization_servers?.includes(U.almanac), JSON.stringify(prm)?.slice(0, 160));
const asm = await (await get(`${U.almanac}/.well-known/oauth-authorization-server`)).json().catch(() => ({}));
check("authorization server offers sign-in (code + PKCE) and app client credentials", ["authorization_code", "refresh_token", "client_credentials"].every((g) => asm.grant_types_supported?.includes(g)) && asm.code_challenge_methods_supported?.includes("S256") && asm.authorization_endpoint === `${U.almanac}/oauth/authorize`, JSON.stringify(asm.grant_types_supported));
const signIn = await get(`${U.almanac}/oauth/authorize?response_type=code&client_id=nobody`, { redirect: "manual" });
check("the sign-in page needs Cloudflare Access", (signIn.status === 302 && /cloudflareaccess\.com/.test(signIn.headers.get("location") ?? "")) || signIn.status === 400 || signIn.status === 403, `${signIn.status} ${signIn.headers.get("location")?.slice(0, 80) ?? ""}`);
check("an invalid builder key is refused", (await get(`${U.almanac}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer bld_${"A".repeat(43)}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) })).status === 401);
if (builderKey) {
  const b = await mcp(builderKey);
  check("MCP with the builder key has every tool", (await b.listTools()).tools.some((t) => t.name === "create_sandbox_app"));
  const sb = JSON.parse((await b.callTool({ name: "create_sandbox_app", arguments: { appName: `live check ${Date.now()}`, services: ["sales.quote"] } })).content[0].text);
  const tok = async (extra) => (await get(`${U.almanac}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(`${sb.clientId}:${sb.clientSecret}`).toString("base64") }, body: new URLSearchParams({ grant_type: "client_credentials", ...extra }) }));
  check("sandbox app can't get the seller persona", (await tok({ persona: "seller" })).status >= 400);
  check("sandbox app can't get write scopes", (await tok({ scope: "quote:write" })).status >= 400);
  const t = await (await tok({})).json();
  const other = await get(`${U.agent}/a2ui`, { method: "POST", headers: { authorization: `Bearer ${t.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ text: "help" }) });
  check("a token for another audience is rejected", other.status === 401 || other.status === 403, String(other.status));
  // Clean up: every run deletes the sandbox app it created, and its secret stops working at once.
  const del = JSON.parse((await b.callTool({ name: "delete_sandbox_app", arguments: { appId: sb.clientId } })).content[0].text);
  check("the live check deletes its sandbox app", del.deleted === sb.clientId);
  check("…and the deleted app can't get tokens", (await tok({})).status >= 400);
  await b.close();
} else {
  console.log("SKIP  MCP tool and sandbox checks with a builder key (set ALMANAC_BUILDER_KEY to run them)");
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
