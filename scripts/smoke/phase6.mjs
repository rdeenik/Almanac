// Phase 6 checks: catalogs and packages serving, release refusal, REST read, validation, resolve, interfaces, search.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { URLS, root, check, done } from "./lib.mjs";

const A = URLS.almanac;
const CANON = JSON.parse(readFileSync(join(root, "almanac.config.json"), "utf8")).platformUrl;
const get = async (p) => { const r = await fetch(A + p); return { status: r.status, type: r.headers.get("content-type") ?? "", text: await r.text() }; };
const post = async (p, body) => { const r = await fetch(A + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };

// ---- release refuses an existing version without changing any file ----
const tree = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? tree(p) : [`${p}:${createHash("sha256").update(readFileSync(p)).digest("hex")}`]; });
const before = [...tree(join(root, "a2ui")), ...tree(join(root, "published"))].join("\n");
let exit = 0, out = "";
try { out = execFileSync("npx", ["tsx", "scripts/release.ts"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { exit = e.status; out = String(e.stderr ?? "") + String(e.stdout ?? ""); }
const after = [...tree(join(root, "a2ui")), ...tree(join(root, "published"))].join("\n");
check("re-running release for existing versions fails", exit !== 0, /nothing to release/.test(out) ? "nothing to release" : out.slice(0, 120));
check("…and changes no file", before === after);

// ---- catalogs ----
const cat = await get("/a2ui/catalogs/sales/v1/catalog.json");
const catDoc = JSON.parse(cat.text);
check("catalog ID URL serves the latest minor", cat.status === 200 && catDoc.metadata.extensions.purplestar.version === "1.2");
check("catalog carries its canonical ID (not the serving host)", catDoc.catalogId === `${CANON}/a2ui/catalogs/sales/v1/catalog.json`, catDoc.catalogId);
const v10 = JSON.parse((await get("/a2ui/catalogs/sales/v1/1.0/catalog.json")).text);
check("a frozen version is served as is", !("StatRow" in v10.components) && "OptionTable" in v10.components);
check("no {{PLATFORM_URL}} token leaks", !cat.text.includes("{{PLATFORM_URL}}"));
check("unknown catalog version is 404", (await get("/a2ui/catalogs/sales/v1/9.9/catalog.json")).status === 404);
check("raw staged files are not public", (await get("/_files/a2ui/catalogs/index.json")).status === 404);

// ---- packages ----
const idx = JSON.parse((await get("/packages/purplestar-a2ui-react/index.json")).text);
const tgzUrl = idx.versions["1.0.0"].tarball;
check("package index links tarballs on this host", tgzUrl === `${A}/packages/purplestar-a2ui-react/1.0.0.tgz`, tgzUrl);
const tgz = Buffer.from(await (await fetch(tgzUrl)).arrayBuffer());
const integrity = "sha512-" + createHash("sha512").update(tgz).digest("base64");
check("tarball downloads and matches its integrity", integrity === idx.versions["1.0.0"].integrity);
check("index declares catalog coverage", idx.versions["1.1.0"].a2ui.catalogs[`${CANON}/a2ui/catalogs/sales/v1/catalog.json`] === "1.2");

// ---- skills and schema ----
const skill = await get("/skills/build-with-purplestar-services/SKILL.md");
check("skill served with PLATFORM_URL substituted", skill.status === 200 && skill.text.includes(`${A}/mcp`) && !skill.text.includes("{{PLATFORM_URL}}"));
const zip = Buffer.from(await (await fetch(`${A}/skills/publish-a-purplestar-service.zip`)).arrayBuffer());
check("skill zip is a zip", zip.subarray(0, 4).toString("hex") === "504b0304");
const schema = JSON.parse((await get("/schemas/service/v1.json")).text);
check("manifest schema served", schema.$id === `${A}/schemas/service/v1.json` && schema.properties.interfaces);

// ---- REST read ----
const list = JSON.parse((await get("/api/v1/services")).text);
check("services listed", list.services.map((s) => s.id).join(",") === "sales.agent,sales.quote");
const quote = JSON.parse((await get("/api/v1/services/sales.quote")).text);
const ops = quote.interfaces.find((i) => i.type === "api")?.descriptor?.operations ?? [];
check("quote service detail shows its OpenAPI operations", ops.some((o) => o.operationId === "pricePreview") && ops.length === 5, `${ops.length} operations`);
const search = JSON.parse((await get("/api/v1/services?q=price%20preview")).text);
check("search finds the OpenAPI operation", search.services[0]?.id === "sales.quote" && search.services[0].matches.some((m) => m.kind === "operation" && m.name.includes("pricePreview")));
const both = JSON.parse((await get("/api/v1/services?q=quote")).text);
check("one query finds capabilities across services", both.services.length === 2);
check("persona filter", JSON.parse((await get("/api/v1/services?persona=customer")).text).services.map((s) => s.id).join() === "sales.quote");
check("interface filter", JSON.parse((await get("/api/v1/services?interface=api")).text).services.length === 1);
const cats = JSON.parse((await get("/api/v1/catalogs/sales")).text);
check("catalog detail lists components with instructions", cats.majors[0].components.find((c) => c.name === "OptionTable")?.instructions?.length > 10);
check("packages listed", JSON.parse((await get("/api/v1/packages")).text).packages.length === 2);

// ---- validation ----
const core = `${CANON}/a2ui/catalogs/core/v1/catalog.json`, sales = `${CANON}/a2ui/catalogs/sales/v1/catalog.json`;
const statRow = [{ version: "1.0", createSurface: { surfaceId: "s", catalogId: core, components: [{ id: "root", component: "Column", children: ["p"] }, { id: "p", component: "StatRow", "@catalogId": sales, label: "Power", value: "3", unit: "kW" }] } }];
const outside = await post("/api/v1/validate/payload", { catalogs: [`${core}@1.0`, `${sales}@1.0`], messages: statRow });
check("validate/payload catches a component outside the declared catalogs", outside.status === 422 && /StatRow is not in sales\/v1@1.0/.test(outside.body.errors?.[0]?.error), outside.body.errors?.[0]?.error);
const inside = await post("/api/v1/validate/payload", { catalogs: [`${core}@1.0`, `${sales}@1.1`], messages: statRow });
check("…and accepts it with sales 1.1 declared", inside.status === 200 && inside.body.ok);
const man = await post("/api/v1/validate/manifest", { manifestUrl: "http://localhost:8791/.well-known/service-manifest.json" });
check("validate/manifest dry run of a registered version", man.status === 200 && man.body.dryRun && man.body.warnings[0]?.includes("no-op"));
const app = await post("/api/v1/validate/app", { renderer: "1.0.0", tokens: "1.0.0", theme: "classic", services: [{ id: "sales.quote" }, { id: "sales.agent" }] });
check("validate/app accepts renderer 1.0.0 for both services", app.status === 200 && app.body.ok);
const appBad = await post("/api/v1/validate/app", { renderer: "0.9.0", theme: "neon", services: [{ id: "sales.quote" }] });
check("validate/app rejects an unpublished renderer and unknown theme", appBad.status === 422 && appBad.body.errors.length === 2);

// ---- resolve ----
const res = await post("/api/v1/resolve", { services: [{ id: "sales.quote" }, { id: "sales.agent" }], theme: "classic" });
check("resolve returns tarball URLs and an install command", res.status === 200 && res.body.install.includes(`${A}/packages/purplestar-a2ui-react/1.0.0.tgz`) && res.body.install.includes("purplestar-tokens/1.0.0.tgz"));
check("resolve returns scopes, endpoints and the token endpoint", res.body.auth.tokenEndpoint === `${A}/oauth/token` && res.body.services.every((s) => s.interfaces.a2ui.endpoint));
const missing = await post("/api/v1/resolve", { services: [{ id: "sales.proposal" }] });
check("resolve explains an unknown service", missing.status === 404);
// The two-majors conflict needs services this registry doesn't have; it is covered by the fixture test in
// platform/core/test/registration.test.ts ("returns a readable conflict ...").

// ---- registration write path ----
const reg = await fetch(`${A}/api/v1/services/sales.quote/versions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ manifestUrl: "http://localhost:8791/.well-known/service-manifest.json" }) });
check("registration without a key is 401", reg.status === 401);

done();
