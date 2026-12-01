// Phase 7 checks: registration rules, builder keys, sandbox apps, MCP read/write tools, skill resources.
// Run with `npm run dev` up. Resets local registrations first (re-registers both services).
import { execFileSync } from "node:child_process";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { URLS, root, secrets, token, decode, check, done } from "./lib.mjs";

const A = URLS.almanac;
const s = secrets();
const post = async (path, body, auth, method = "POST") => {
  const r = await fetch(A + path, { method, headers: { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

// ---- reset local registrations and register both services with their own keys ----
execFileSync("npx", ["wrangler", "d1", "execute", "almanac", "--local", "--persist-to", `${root}/.wrangler/state/almanac`, "--command",
  "DELETE FROM service_versions; DELETE FROM service_interfaces; DELETE FROM service_health; DELETE FROM app_dependencies; DELETE FROM credentials WHERE subject_id LIKE 'sandbox.%'; DELETE FROM clients WHERE id LIKE 'sandbox.%';"],
  { cwd: `${root}/platform/api`, stdio: ["ignore", "ignore", "inherit"] });
const quoteManifest = `${URLS.quote}/.well-known/service-manifest.json`, agentManifest = `${URLS.agent}/.well-known/service-manifest.json`;
const q1 = await post("/api/v1/services/sales.quote/versions", { manifestUrl: quoteManifest }, s.registration["sales.quote"]);
check("sales.quote registers with its own key", q1.status === 201, `${q1.status} ${q1.body.errors?.[0] ?? ""}`);
const a1 = await post("/api/v1/services/sales.agent/versions", { manifestUrl: agentManifest }, s.registration["sales.agent"]);
check("sales.agent registers with its own key", a1.status === 201, `${a1.status} ${a1.body.errors?.[0] ?? ""}`);

// ---- registration rules ----
const cross = await post("/api/v1/services/sales.agent/versions", { manifestUrl: agentManifest }, s.registration["sales.quote"]);
check("a registration key for sales.quote can't register sales.agent", cross.status === 401);
const again = await post("/api/v1/services/sales.quote/versions", { manifestUrl: quoteManifest }, s.registration["sales.quote"]);
check("identical re-registration returns the original report", again.status === 200 && JSON.stringify(again.body) === JSON.stringify(q1.body));
const live = await (await fetch(quoteManifest)).json();
const changed = await post("/api/v1/validate/manifest", { manifest: { ...live, description: "Changed without a version bump" } });
check("changed content for a registered version is rejected", changed.status === 422 && /already registered with different content/.test(changed.body.errors?.[0]));
const otherHost = await post("/api/v1/services/sales.quote/versions", { manifestUrl: agentManifest }, s.registration["sales.quote"]);
check("a manifest on another host is rejected", otherHost.status === 422 && /allowed host/.test(otherHost.body.errors?.[0]), otherHost.body.errors?.[0]);
const noKey = await post("/api/v1/services/sales.quote/versions", { manifestUrl: quoteManifest });
check("registration without a key is 401", noKey.status === 401);

// ---- MCP ----
async function mcp(key) {
  const client = new Client({ name: "almanac-smoke", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${A}/mcp`), key ? { requestInit: { headers: { authorization: `Bearer ${key}` } } } : {});
  await client.connect(transport);
  return client;
}
const anon = await mcp();
const readTools = (await anon.listTools()).tools.map((t) => t.name).sort();
check("MCP without a key lists only read tools", !readTools.includes("create_sandbox_app") && !readTools.includes("register_app") && readTools.includes("resolve"), readTools.join(","));
const builder = await mcp(s.builder);
const allTools = (await builder.listTools()).tools.map((t) => t.name);
check("MCP with a builder key lists write tools too", allTools.includes("create_sandbox_app") && allTools.includes("register_app") && allTools.length === readTools.length + 2);
const bad = await fetch(`${A}/mcp`, { method: "POST", headers: { authorization: "Bearer bld_not_a_real_key", "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" });
check("MCP with an invalid builder key is 401", bad.status === 401);

const text = (r) => r.content?.[0]?.text ?? "";
const search = JSON.parse(text(await anon.callTool({ name: "search_services", arguments: { query: "price preview" } })));
check("MCP search_services answers", search.services[0]?.id === "sales.quote");
const svc = JSON.parse(text(await anon.callTool({ name: "get_service", arguments: { id: "sales.quote" } })));
check("MCP get_service includes an example payload", Array.isArray(svc.examples?.["quote.builder"]?.messages) && svc.a2ui.actions["quote.open"] === "quote:read");
const cat = JSON.parse(text(await anon.callTool({ name: "get_catalog", arguments: { name: "sales" } })));
check("MCP get_catalog answers with instructions", cat.version === "1.2" && cat.components.OptionTable.instructions.length > 10);
const tokensOut = JSON.parse(text(await anon.callTool({ name: "get_design_tokens", arguments: { theme: "classic" } })));
check("MCP get_design_tokens marks customizable tokens", tokensOut.tokens.some((t) => t.customizable) && tokensOut.tokens.some((t) => !t.customizable));
const res = JSON.parse(text(await anon.callTool({ name: "resolve", arguments: { services: [{ id: "sales.quote" }], theme: "classic" } })));
check("MCP resolve returns tarball URLs", res.install?.includes("/packages/purplestar-a2ui-react/1.0.0.tgz"));
const scaffold = JSON.parse(text(await anon.callTool({ name: "scaffold_app", arguments: { appName: "Customer portal", services: [{ id: "sales.quote" }], theme: "classic" } })));
const files = Object.fromEntries(scaffold.files.map((f) => [f.path, f.content]));
check("MCP scaffold_app returns an app with a BFF", !!files["worker/index.ts"] && files["package.json"].includes(".tgz") && !files["src/App.tsx"].includes("workers.dev"));
const vp = JSON.parse(text(await anon.callTool({ name: "validate_payload", arguments: { catalogs: [`${cat.catalogId.replace("sales", "core")}@1.0`], messages: [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: cat.catalogId.replace("sales", "core"), components: [{ id: "root", component: "OptionTable", rows: [], columns: [] }] } }] } })));
check("MCP validate_payload catches an undeclared component", vp.ok === false);
const va = JSON.parse(text(await anon.callTool({ name: "validate_app", arguments: { packageJson: { dependencies: { "@purplestar/a2ui-react": "^1.0.0" } }, styleRules: `.x { color: ${"#"}ff0000 }`, tokenOverrides: { "--ps-color-text": "red" }, browserSource: "fetch('http://localhost:8791/a2ui')" } })));
const rules = va.findings.map((f) => f.rule);
check("MCP validate_app flags ranges, raw hex, locked tokens and service URLs", ["platform-package-range", "raw-hex", "locked-token", "service-url-in-browser"].every((r) => rules.includes(r)), rules.join(","));
const skill = await anon.readResource({ uri: "skill://build-with-purplestar-services" });
check("MCP serves skills as resources", skill.contents[0].text.includes(`${A}/mcp`));

// ---- sandbox apps ----
const sbNoKey = await post("/api/v1/sandbox-apps", { name: "x", services: ["sales.quote"] });
check("sandbox-apps needs a builder key", sbNoKey.status === 401);
const sb = JSON.parse(text(await builder.callTool({ name: "create_sandbox_app", arguments: { appName: "Smoke customer", services: ["sales.quote", "sales.agent"] } })));
check("sandbox app: customer persona, read scopes, sandbox-capable services only", sb.persona === "customer" && sb.scopes.join() === "quote:read" && sb.audiences.join() === "sales.quote" && sb.skipped.some((x) => x.service === "sales.agent"));
const seller = await token(sb.clientId, sb.clientSecret, { persona: "seller" });
check("a sandbox app can't get the seller persona", seller.status >= 400);
const write = await token(sb.clientId, sb.clientSecret, { scope: "quote:write" });
check("a sandbox app can't get write scopes", write.status >= 400);
const t = await token(sb.clientId, sb.clientSecret);
const claims = decode(t.body.access_token);
check("a sandbox app gets a customer token with quote:read", t.status === 200 && claims.persona === "customer" && claims.scope === "quote:read");

// The sandbox token opens Q-1042 read-only at the quote service (as a BFF would).
const open = await fetch(`${URLS.quote}/a2ui`, { method: "POST", headers: { authorization: `Bearer ${t.body.access_token}`, "content-type": "application/json" }, body: JSON.stringify({ version: "1.0", action: { name: "quote.open", surfaceId: "quote-Q-1042", sourceComponentId: "x", timestamp: new Date().toISOString(), context: { quoteId: "Q-1042", step: 2 } } }) });
const openText = await open.text();
check("…and sees Q-1042 read-only, with list and net price only", open.status === 200 && !openText.includes("quote.submit") && /net/i.test(openText) && !/margin|discount|partnerMonthly/i.test(openText));

// ---- app dependencies ----
const depByToken = await post(`/api/v1/apps/${sb.clientId}/dependencies`, { services: [{ id: "sales.quote", range: "^1.0.0" }], renderer: "1.0.0", tokens: "1.0.0", theme: "classic" }, t.body.access_token, "PUT");
check("an app registers its dependencies with its own token", depByToken.status === 200, `${depByToken.status} ${depByToken.body.message ?? ""}`);
const regErr = await builder.callTool({ name: "register_app", arguments: { appId: "portal.partner", dependencies: [{ id: "sales.quote" }] } }).catch((e) => ({ isError: true, content: [{ text: String(e) }] }));
check("register_app refuses apps the builder didn't create", regErr.isError === true && /only register apps you created/.test(text(regErr)));
const consumers = (await (await fetch(`${A}/api/v1/services/sales.quote`)).json()).consumers;
check("the service page lists the app as a consumer", consumers.some((c) => c.appId === sb.clientId && c.renderer === "1.0.0"));

await anon.close(); await builder.close();
done();
