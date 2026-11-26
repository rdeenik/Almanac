import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { URLS, root, secrets, token, check, done } from "./lib.mjs";

const action = (name, context) => ({ version: "1.0", action: { name, surfaceId: "quote-Q-1042", sourceComponentId: "smoke", timestamp: new Date().toISOString(), context } });
const keysOf = (v, out = new Set()) => { if (Array.isArray(v)) v.forEach((x) => keysOf(x, out)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { out.add(k); keysOf(x, out); } return out; };
const bffOpen = async (portal, step) => (await fetch(`${portal}/bff/a2ui/sales.quote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action("quote.open", { quoteId: "Q-1042", step })) })).json();

// Reset to a known state first (seller app has demo:reset locally).
await fetch(`${URLS.seller}/bff/reset`, { method: "POST" });

for (const step of [0, 1, 2]) {
  const r = await bffOpen(URLS.partner, step);
  const k = keysOf(r);
  const s = JSON.stringify(r).toLowerCase();
  check(`partner BFF response, step ${step + 1}: no margin or discount fields`, r.messages?.length > 0 && !k.has("marginPct") && !k.has("discountPct") && !s.includes("margin") && !s.includes("discount"));
}
const session = await (await fetch(`${URLS.partner}/bff/session`)).json();
check("partner session persona comes from the token", session.persona === "partner", `persona=${session.persona}`);

const noToken = await fetch(`${URLS.quote}/a2ui`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action("quote.open", { quoteId: "Q-1042" })) });
check("quote service without a token: 401", noToken.status === 401);
check("quote service sends no CORS headers", !noToken.headers.get("access-control-allow-origin"));
const pre = await fetch(`${URLS.quote}/a2ui`, { method: "OPTIONS", headers: { origin: "https://evil.example", "access-control-request-method": "POST" } });
check("CORS preflight is not allowed", !pre.headers.get("access-control-allow-origin"));

const s = secrets();
const t = (await token("portal.partner", s.clients["portal.partner"])).body.access_token;
const direct = async (headers = {}) => (await fetch(`${URLS.quote}/a2ui`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${t}`, ...headers }, body: JSON.stringify(action("quote.open", { quoteId: "Q-1042", step: 1 })) })).json();
const forged = await direct({ "X-Demo-Persona": "seller" });
check("forged X-Demo-Persona: seller changes nothing", JSON.stringify(forged) === JSON.stringify(await direct()) && !keysOf(forged).has("marginPct"));
const tampered = t.slice(0, -4) + (t.endsWith("AAAA") ? "BBBB" : "AAAA");
const tr = await fetch(`${URLS.quote}/a2ui`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${tampered}` }, body: JSON.stringify(action("quote.open", { quoteId: "Q-1042" })) });
check("tampered token: 401", tr.status === 401);

// Edits rejected after submit (through the partner BFF).
const post = (a) => fetch(`${URLS.partner}/bff/a2ui/sales.quote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
check("edit while draft works", (await post(action("quote.setTerm", { quoteId: "Q-1042", termMonths: ["36"] }))).status === 200);
const sub = await (await post(action("quote.submit", { quoteId: "Q-1042" }))).json();
check("submit reports the quote.submitted outcome", sub.outcomes?.[0]?.type === "quote.submitted");
const after = await post(action("quote.setCapacity", { quoteId: "Q-1042", capacityTb: ["500"] }));
const afterBody = await after.json();
check("edit after submit is rejected with a readable message", after.status === 409 && /edits are closed/i.test(afterBody.message), afterBody.message);
await fetch(`${URLS.seller}/bff/reset`, { method: "POST" });

// Browser bundles: no service URLs, tokens or secrets.
const all = Object.values(s.clients).concat(Object.values(s.registration), [s.builder, s.signingKey.d]);
for (const portal of ["partner-portal", "seller-portal"]) {
  const dir = resolve(root, "portals", portal, "dist/assets");
  const text = readdirSync(dir).map((f) => readFileSync(resolve(dir, f), "utf8")).join("\n");
  const bad = [/sales-quote/, /sales-agent/, /localhost:879\d/, /eyJhbGciOi/, /\b(app|svc|bld)_[A-Za-z0-9_-]{40,}/].filter((re) => re.test(text));
  check(`${portal} bundle has no service URLs, tokens or secrets`, bad.length === 0 && !all.some((x) => text.includes(x)), bad.map(String).join(" "));
}
done();
