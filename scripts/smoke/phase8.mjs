// Phase 8 checks: the admin Worker under the local dev bypass. Secrets shown by the admin are parsed from the page
// and used, never printed. (Access JWT and allowlist enforcement are unit tested in platform/admin/test.)
import { URLS, token, decode, check, done } from "./lib.mjs";

const ADMIN = URLS.admin, A = URLS.almanac;
const run = Math.random().toString(36).slice(2, 7);
const get = async (p) => { const r = await fetch(ADMIN + p); return { status: r.status, text: await r.text() }; };
const post = async (p, fields, origin = ADMIN) => {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) for (const x of [].concat(v)) body.append(k, x);
  const r = await fetch(ADMIN + p, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", ...(origin ? { origin } : {}) }, body });
  return { status: r.status, text: await r.text() };
};
const secretIn = (html) => /class="secret"[^>]*value="([^"]+)"/.exec(html)?.[1];
const builderTools = async (key) => {
  const r = await fetch(`${A}/api/v1/sandbox-apps`, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ name: `probe ${run}`, services: ["nope.none"] }) });
  return r.status; // 400 = key accepted (no usable services), 401 = key refused
};

check("admin overview loads under the dev bypass", (await get("/")).status === 200);
check("state changes without an Origin are refused (CSRF)", (await post("/domains", { name: `x${run}`, owner: "x" }, null)).status === 403);
check("state changes from another origin are refused", (await post("/domains", { name: `x${run}`, owner: "x" }, "https://evil.example")).status === 403);

// ---- domains and services ----
const dom = `smoke${run}`;
check("add a domain", (await post("/domains", { name: dom, owner: "Smoke team" })).status === 303 && (await get("/domains")).text.includes(dom));
const svc = await post("/services", { id: `${dom}.thing`, name: "Thing", owner_team: "Smoke", contact_email: "smoke@example.com", allowed_host: `thing-${run}.example.com`, persona: "seller", scopes: [] });
check("create a service: registration key and client secret shown once", svc.status === 200 && (svc.text.match(/class="secret"/g) ?? []).length === 2);
const badSvc = await post("/services", { id: `nodomain${run}.thing`, name: "x", owner_team: "x", contact_email: "x@example.com", allowed_host: "x.example.com", persona: "seller" });
check("a service ID outside the allowed domains is refused", badSvc.status === 400);
check("services page shows versions and health", /1\.0\.0/.test((await get("/services")).text) && /ok|down|unknown/.test((await get("/services")).text));

// ---- builders: issue, rotate (grace), revoke, suspend ----
const bid = `smoke-${run}`;
const added = await post("/builders", { id: bid, name: "Smoke builder", email: `smoke-${run}@example.com` });
const key1 = secretIn(added.text);
check("add a builder and issue a key", added.status === 200 && key1?.startsWith("bld_"));
check("…the key works", (await builderTools(key1)) === 400);
const key2 = secretIn((await post(`/builders/${bid}/rotate`, {})).text);
check("rotate: the old key keeps working until the new one is used", key2?.startsWith("bld_") && key2 !== key1 && (await builderTools(key1)) === 400);
check("…and the new key's first use revokes the old one", (await builderTools(key2)) === 400 && (await builderTools(key1)) === 401);
const creds = (await get(`/credentials?subject=${bid}`)).text;
const credIds = [...creds.matchAll(/action="\/credentials\/([^/]+)\/revoke"/g)].map((m) => m[1]);
for (const id of credIds) await post(`/credentials/${id}/revoke`, {});
check("revoke: revoked keys stop working", credIds.length === 1 && (await builderTools(key2)) === 401);
const key3 = secretIn((await post(`/builders/${bid}/rotate`, {})).text);
await post(`/builders/${bid}/status`, { status: "suspended" });
check("suspend: a suspended builder's key stops working", (await builderTools(key3)) === 401);
await post(`/builders/${bid}/status`, { status: "active" });
check("activate: it works again", (await builderTools(key3)) === 400);

// ---- apps: create, fixed persona, promote ----
const appId = `smoke.app${run}`;
const created = await post("/apps", { id: appId, name: "Smoke app", persona: "customer", scopes: ["quote:read"], audiences: ["sales.quote"] });
const appSecret = secretIn(created.text);
check("create an app with a client secret", created.status === 200 && appSecret?.startsWith("app_"));
let t = await token(appId, appSecret);
check("…its token has the fixed persona", t.status === 200 && decode(t.body.access_token).persona === "customer");
await post(`/apps/${appId}`, { persona: "partner", scopes: ["quote:read", "quote:write"], audiences: ["sales.quote"], status: "active" });
t = await token(appId, appSecret);
check("promote: persona and scopes change", decode(t.body.access_token).persona === "partner" && decode(t.body.access_token).scope.includes("quote:write"));
await post(`/apps/${appId}`, { persona: "partner", scopes: ["quote:read"], audiences: ["sales.quote"], status: "suspended" });
check("suspend an app: no more tokens", (await token(appId, appSecret)).status === 401);

// ---- audit ----
const audit = (await get(`/audit?q=${run}`)).text;
for (const action of ["domain.add", "service.create", "builder.create", "credential.issue", "credential.superseded", "credential.revoke", "builder.suspend", "client.create", "client.update"]) {
  check(`audit log records ${action}`, audit.includes(action));
}
check("audit log records credential use", (await get(`/audit?q=credential.use`)).text.includes("credential.use"));
check("no secret appears in the audit log", ![key1, key2, key3, appSecret].some((k) => audit.includes(k)));

done();
