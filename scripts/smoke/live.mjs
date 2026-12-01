// Checks against the deployed Workers: everything that must refuse an anonymous caller does, and the few open URLs work.
// Optional: ALMANAC_BUILDER_KEY in the environment enables the signed-in checks (registry reads and downloads with a key,
// registration and health, MCP tools, a sandbox app and the service flow with its token). Prints no secret.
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

// ---- open URLs: health, and the OAuth plumbing clients need before they have a credential ----
for (const [name, url] of [["registry", `${U.almanac}/health`], ["quote", `${U.quote}/health`], ["agent", `${U.agent}/health`]]) {
  check(`${name} is up`, (await get(url)).status === 200, url);
}
for (const p of ["/.well-known/jwks.json", "/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource/mcp"]) {
  check(`registry ${p} is open`, (await get(U.almanac + p)).status === 200);
}
const jwks = (await json(`${U.almanac}/.well-known/jwks.json`)).body;
check("JWKS publishes only public keys", jwks.keys.length >= 1 && jwks.keys.every((k) => !("d" in k)));

// ---- nothing else on the registry is anonymous ----
const toAccess = (r) => (r.status === 302 || r.status === 303) && /cloudflareaccess\.com/.test(r.headers.get("location") ?? "");
const DOWNLOADS = ["/schemas/service/v1.json", "/a2ui/catalogs/sales/v2/catalog.json", "/packages/purplestar-a2ui-react/index.json", "/packages/purplestar-tokens/1.0.0.tgz", "/skills/index.json", "/skills/build-with-purplestar-services/SKILL.md", "/skills/build-with-purplestar-services.zip"];
const API_READS = ["/api/v1/services", "/api/v1/services/sales.quote", "/api/v1/catalogs", "/api/v1/packages"];
for (const p of [...DOWNLOADS, ...API_READS]) {
  const r = await get(U.almanac + p);
  check(`registry ${p} needs a credential`, r.status === 401 && /Bearer/.test(r.headers.get("www-authenticate") ?? ""), String(r.status));
}
for (const p of ["/", "/services", "/packages", "/skills"]) {
  const r = await get(U.almanac + p);
  check(`registry page ${p} needs a sign-in`, toAccess(r) || r.status === 401, `${r.status} ${r.headers.get("location")?.slice(0, 60) ?? ""}`);
}
for (const [p, body] of [["/api/v1/resolve", { services: [{ id: "sales.quote" }] }], ["/api/v1/validate/app", { renderer: "1.0.0", services: [{ id: "sales.quote" }] }]]) {
  check(`registry POST ${p} needs a credential`, (await get(U.almanac + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).status === 401);
}
check("registry refuses an invalid key, and a browser cookie never counts for a write", (await get(`${U.almanac}/api/v1/packages`, { headers: { authorization: `Bearer bld_${"A".repeat(43)}` } })).status === 401
  && (await get(`${U.almanac}/api/v1/resolve`, { method: "POST", headers: { "content-type": "application/json", cookie: "CF_Authorization=x.y.z" }, body: "{}" })).status === 401);

// ---- services' discovery files go only to Almanac ----
for (const [name, base, paths] of [["quote", U.quote, ["/.well-known/service-manifest.json", "/openapi.json", "/examples/quote-builder-step3-seller.json"]], ["agent", U.agent, ["/.well-known/service-manifest.json"]], ["tco", U.tco, ["/.well-known/service-manifest.json"]], ["proposal", U.proposal, ["/.well-known/service-manifest.json"]]]) {
  for (const p of paths) check(`${name} ${p} needs Almanac's discovery token`, (await get(base + p)).status === 401);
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

// ---- portals: both need a person's sign-in; their bundles hold no service URL, token or secret ----
for (const [name, base] of [["partner", U.partner], ["seller", U.seller]]) {
  check(`${name} portal without a login redirects to Cloudflare Access`, toAccess(await get(`${base}/`)));
  const session = await get(`${base}/bff/session`);
  check(`${name} /bff/session doesn't answer without a login`, session.status !== 200 && !/"persona"/.test(await session.text()), String(session.status));
  const r = await get(`${base}/bff/a2ui/sales.quote`, { method: "POST", headers: { "content-type": "text/plain", origin: "https://evil.example", "sec-fetch-site": "cross-site" }, body: action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: 1000 }) });
  check(`${name} portal refuses a cross-site POST`, r.status === 403 || toAccess(r), String(r.status));
}
const forgedPortal = await get(`${U.partner}/bff/session`, { headers: { "cf-access-jwt-assertion": "eyJhbGciOiJSUzI1NiJ9.eyJlbWFpbCI6ImFAYi5jIn0.x" } });
check("a forged Access JWT doesn't open the partner BFF", forgedPortal.status !== 200, String(forgedPortal.status));
const BAD = [/sales-quote\./, /sales-agent\./, /sales-tco\./, /sales-proposal\./, /almanac-registry\.[a-z0-9.-]+\/(?!a2ui\/catalogs\/)/, /\/oauth\/token/, /\b(app|svc|bld)_[A-Za-z0-9_-]{20,}/, /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\./];
for (const name of ["partner", "seller"]) {
  // Both bundles are behind Access; check this commit's build output instead (same source as the deploy).
  // Catalog IDs (almanac-registry…/a2ui/catalogs/…) are names the renderer matches on; any other registry URL is flagged.
  const dir = `${root}/portals/${name}-portal/dist/assets`;
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".js")) : [];
  const bundle = files.map((f) => readFileSync(`${dir}/${f}`, "utf8")).join("");
  const bad = BAD.filter((re) => re.test(bundle));
  check(`${name} browser bundle (local build) has no service URLs, tokens or secrets`, files.length > 0 && bad.length === 0, files.length ? bad.map(String).join(" ") : `run npm run build:${name} first`);
}

// ---- size limits ----
const big = action("quote.open", { quoteId: "Q-1042", pad: "x".repeat(70 * 1024) });
for (const [name, base] of [["quote", U.quote], ["agent", U.agent], ["tco", U.tco], ["proposal", U.proposal]]) {
  check(`${name} service: an oversized body gets 413`, (await get(`${base}/a2ui`, { method: "POST", headers: { "content-type": "application/json" }, body: big })).status === 413);
  check(`${name} service: no token and an invalid body still gets 401`, (await get(`${base}/a2ui`, { method: "POST", headers: { "content-type": "application/json" }, body: "{\"nonsense\":" })).status === 401);
}

// ---- the customer proposal page: a capability link; without a valid one it's a 404 ----
check("a proposal link without its token is a 404", (await get(`${U.proposalPortal}/proposals/Q-1042`)).status === 404);
check("a proposal link with a made-up token is a 404", (await get(`${U.proposalPortal}/proposals/Q-1042?t=${Math.floor(Date.now() / 1000) + 3600}.${"A".repeat(43)}`)).status === 404);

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
  const auth = { authorization: `Bearer ${builderKey}` };
  for (const p of [...DOWNLOADS, ...API_READS]) check(`registry ${p} with a builder key`, (await get(U.almanac + p, { headers: auth })).status === 200);
  const services = (await json(`${U.almanac}/api/v1/services`, { headers: auth })).body?.services ?? [];
  for (const id of ["sales.quote", "sales.agent", "sales.tco", "sales.proposal"]) {
    const s = services.find((x) => x.id === id);
    check(`${id} is registered`, !!s, s ? `version ${s.version}` : "not listed");
    const d = (await json(`${U.almanac}/api/v1/services/${id}`, { headers: auth })).body;
    check(`${id} is healthy`, d?.health?.ok === true, d?.health ? `checked ${d.health.checkedAt}` : "no health yet (open its page once and retry)");
  }
  const b = await mcp(builderKey);
  const svc = JSON.parse((await b.callTool({ name: "get_service", arguments: { id: "sales.quote" } })).content[0].text);
  check("Almanac still reads the quote service's examples (with its discovery token)", Object.values(svc.examples ?? {}).some((e) => typeof e === "object" && e?.messages?.length), JSON.stringify(svc.examples)?.slice(0, 120));
  check("MCP with the builder key has every tool", (await b.listTools()).tools.some((t) => t.name === "create_sandbox_app"));
  const sb = JSON.parse((await b.callTool({ name: "create_sandbox_app", arguments: { appName: `live check ${Date.now()}`, services: ["sales.quote"] } })).content[0].text);
  const tok = async (extra) => (await get(`${U.almanac}/oauth/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + Buffer.from(`${sb.clientId}:${sb.clientSecret}`).toString("base64") }, body: new URLSearchParams({ grant_type: "client_credentials", ...extra }) }));
  check("sandbox app can't get the seller persona", (await tok({ persona: "seller" })).status >= 400);
  check("sandbox app can't get write scopes", (await tok({ scope: "quote:write" })).status >= 400);
  const t = await (await tok({})).json();
  const other = await get(`${U.agent}/a2ui`, { method: "POST", headers: { authorization: `Bearer ${t.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ text: "help" }) });
  check("a token for another audience is rejected", other.status === 401 || other.status === 403, String(other.status));
  // The sandbox app's token: the quote surface on sales/v2 with customer prices only; it can't read discovery files.
  const open = await get(`${U.quote}/a2ui`, { method: "POST", headers: { authorization: `Bearer ${t.access_token}`, "content-type": "application/json" }, body: action("quote.open", { quoteId: "Q-1042", step: 3 }) });
  const openText = await open.text();
  check("sandbox token opens the quote on sales/v2, without margin or discount", open.status === 200 && /\/a2ui\/catalogs\/sales\/v2\/catalog\.json/.test(openText) && !/margin|discount/i.test(openText), String(open.status));
  check("an app token doesn't open a service's discovery files", (await get(`${U.quote}/.well-known/service-manifest.json`, { headers: { authorization: `Bearer ${t.access_token}` } })).status === 403);
  check("the sandbox app's client secret downloads a package (npm installs in CI)", (await get(`${U.almanac}/packages/purplestar-tokens/1.0.0.tgz`, { headers: { authorization: `Bearer ${sb.clientSecret}` } })).status === 200);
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
