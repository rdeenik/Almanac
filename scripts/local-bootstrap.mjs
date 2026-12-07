// Local dev bootstrap. Runs before `wrangler dev`, entirely offline.
// - Generates a local ES256 signing key and local secrets on first run (.local/secrets.json, gitignored, 0600).
// - Seeds local D1 with the demo services, apps and a dev builder. Only hashes are stored, as in production.
// - Writes .dev.vars per Worker (gitignored). Nothing secret is printed.
import { createHash, randomBytes, webcrypto } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const L = (port) => `http://localhost:${port}`;
const secret = (prefix) => `${prefix}_${randomBytes(32).toString("base64url")}`;
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const sq = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function signingJwk() {
  const { privateKey } = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = await webcrypto.subtle.exportKey("jwk", privateKey);
  const thumb = createHash("sha256").update(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y })).digest("base64url");
  return { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d, kid: `local-${thumb.slice(0, 16)}`, alg: "ES256" };
}

export const LOCAL_CLIENTS = [
  { id: "portal.partner", type: "app", name: "Partner portal", url: "http://localhost:8801/", persona: "partner", scopes: ["quote:read", "quote:write", "agent:chat", "tco:read", "proposal:read", "proposal:write"], audiences: ["sales.quote", "sales.agent", "sales.tco", "sales.proposal"] },
  { id: "portal.seller", type: "app", name: "Seller portal", url: "http://localhost:8802/", persona: "seller", scopes: ["quote:read", "quote:write", "agent:chat", "demo:reset", "tco:read", "proposal:read", "proposal:write"], audiences: ["sales.quote", "sales.agent", "sales.tco", "sales.proposal"] },
  { id: "sales.quote", type: "service", name: "Quote builder", persona: "seller", scopes: [], audiences: [] },
  { id: "sales.agent", type: "service", name: "Sales agent", persona: "seller", scopes: ["quote:read"], audiences: ["sales.quote"] },
  { id: "sales.tco", type: "service", name: "TCO comparison", persona: "seller", scopes: [], audiences: [] },
  // The proposal page shows customer prices: its own client has the customer persona.
  { id: "sales.proposal", type: "service", name: "Digital proposal", persona: "customer", scopes: ["quote:read", "tco:read"], audiences: ["sales.quote", "sales.tco"] },
  // The customer's proposal page: customer persona, read-only, only the proposal service.
  { id: "portal.proposal", type: "app", name: "Proposal portal", persona: "customer", scopes: ["proposal:read"], audiences: ["sales.proposal"] },
];
const LOCAL_SERVICES = [
  { id: "sales.quote", name: "Quote builder", owner_team: "CPQ", contact: "cpq-team@example.com", host: "localhost:8791" },
  { id: "sales.agent", name: "Sales agent", owner_team: "Sales AI", contact: "sales-ai@example.com", host: "localhost:8792" },
  { id: "sales.tco", name: "TCO comparison", owner_team: "Value Engineering", contact: "value-eng@example.com", host: "localhost:8793" },
  { id: "sales.proposal", name: "Digital proposal", owner_team: "Sales Experience", contact: "sales-experience@example.com", host: "localhost:8794" },
];

export async function bootstrapLocal({ root, stateDir }) {
  const dir = resolve(root, ".local");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, "secrets.json");
  let s = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  if (!s) {
    s = {
      signingKey: await signingJwk(),
      clients: Object.fromEntries(LOCAL_CLIENTS.map((c) => [c.id, secret("app")])),
      registration: Object.fromEntries(LOCAL_SERVICES.map((x) => [x.id, secret("svc")])),
      builder: secret("bld"),
      proposalShare: secret("shr"),
    };
    writeFileSync(file, JSON.stringify(s, null, 2), { mode: 0o600 });
    console.log("[bootstrap] generated local signing key and local credentials in .local/ (gitignored)");
  }
  // Clients and services added since the secrets file was made get their own credentials.
  let added = false;
  for (const c of LOCAL_CLIENTS) if (!s.clients[c.id]) { s.clients[c.id] = secret("app"); added = true; }
  for (const x of LOCAL_SERVICES) if (!s.registration[x.id]) { s.registration[x.id] = secret("svc"); added = true; }
  if (!s.proposalShare) { s.proposalShare = secret("shr"); added = true; }
  if (added) writeFileSync(file, JSON.stringify(s, null, 2), { mode: 0o600 });

  // Seed local D1 (idempotent). Hashes only.
  const now = new Date().toISOString();
  const far = new Date(Date.now() + 3650 * 86400_000).toISOString();
  const rows = [];
  for (const x of LOCAL_SERVICES) {
    rows.push(`INSERT OR IGNORE INTO services (id,name,domain,owner_team,contact_email,allowed_host,status,created_at) VALUES (${sq(x.id)},${sq(x.name)},'sales',${sq(x.owner_team)},${sq(x.contact)},${sq(x.host)},'active',${sq(now)});`);
    rows.push(`INSERT OR IGNORE INTO credentials (id,type,subject_id,prefix,hash,created_by,created_at,expires_at) VALUES (${sq("local-reg-" + x.id)},'service_registration',${sq(x.id)},${sq(s.registration[x.id].slice(0, 8))},${sq(sha256(s.registration[x.id]))},'local-bootstrap',${sq(now)},${sq(far)});`);
  }
  for (const c of LOCAL_CLIENTS) {
    rows.push(`INSERT INTO clients (id,type,name,persona,scopes,audiences,sandbox,status,url,created_by,created_at) VALUES (${sq(c.id)},${sq(c.type)},${sq(c.name)},${sq(c.persona)},${sq(JSON.stringify(c.scopes))},${sq(JSON.stringify(c.audiences))},0,'active',${c.url ? sq(c.url) : "NULL"},'local-bootstrap',${sq(now)}) ON CONFLICT(id) DO UPDATE SET persona = excluded.persona, scopes = excluded.scopes, audiences = excluded.audiences, url = excluded.url;`);
    rows.push(`INSERT OR IGNORE INTO credentials (id,type,subject_id,prefix,hash,created_by,created_at,expires_at) VALUES (${sq("local-client-" + c.id)},${sq(c.type === "service" ? "service" : "app")},${sq(c.id)},${sq(s.clients[c.id].slice(0, 8))},${sq(sha256(s.clients[c.id]))},'local-bootstrap',${sq(now)},${sq(far)});`);
  }
  rows.push(`INSERT OR IGNORE INTO builders (id,name,email,status,created_by,created_at) VALUES ('dev','Local developer','dev@localhost','active','local-bootstrap',${sq(now)});`);
  rows.push(`INSERT OR IGNORE INTO credentials (id,type,subject_id,prefix,hash,created_by,created_at,expires_at) VALUES ('local-builder-dev','builder','dev',${sq(s.builder.slice(0, 8))},${sq(sha256(s.builder))},'local-bootstrap',${sq(now)},${sq(far)});`);
  const sqlFile = resolve(dir, "seed.sql");
  writeFileSync(sqlFile, rows.join("\n") + "\n", { mode: 0o600 });
  const r = spawnSync("npx", ["wrangler", "d1", "execute", "almanac", "--local", "--persist-to", stateDir("almanac"), "--file", sqlFile], { cwd: resolve(root, "platform/api"), stdio: ["ignore", "ignore", "inherit"] });
  if (r.status !== 0) throw new Error("local D1 seed failed");

  const platform = L(8787);
  const common = { PLATFORM_URL: platform, ENVIRONMENT: "development" };
  const svc = (id, port) => ({ ...common, PUBLIC_URL: L(port), TOKEN_ISSUER: platform, JWKS_URL: `${platform}/.well-known/jwks.json`, SERVICE_CLIENT_ID: id, SERVICE_CLIENT_SECRET: s.clients[id] });
  const portal = (id) => ({ ...common, TOKEN_ENDPOINT: `${platform}/oauth/token`, APP_CLIENT_ID: id, APP_CLIENT_SECRET: s.clients[id] });
  const vars = {
    "platform/api": { ...common, DEV_BUILDER_EMAIL: "dev@localhost", ALMANAC_SIGNING_KEY: JSON.stringify(s.signingKey), SERVICE_BINDINGS: "localhost:8791=SALES_QUOTE,localhost:8792=SALES_AGENT,localhost:8793=SALES_TCO,localhost:8794=SALES_PROPOSAL" },
    "platform/admin": { ...common, DEV_ADMIN_EMAIL: "dev@localhost", ADMIN_EMAILS: "dev@localhost" },
    "services/quote-service": svc("sales.quote", 8791),
    "services/agent-service": svc("sales.agent", 8792),
    "services/tco-service": svc("sales.tco", 8793),
    "services/proposal-service": { ...svc("sales.proposal", 8794), TOKEN_ENDPOINT: `${platform}/oauth/token`, PROPOSAL_PORTAL_URL: L(8804), PROPOSAL_SHARE_SECRET: s.proposalShare },
    "portals/proposal-portal": { ...portal("portal.proposal"), PROPOSAL_SHARE_SECRET: s.proposalShare },
    "portals/partner-portal": { ...portal("portal.partner"), DEV_ACCESS_EMAIL: "dev@localhost", ALLOWED_EMAILS: "dev@localhost" },
    "portals/seller-portal": { ...portal("portal.seller"), DEV_ACCESS_EMAIL: "dev@localhost", ALLOWED_EMAILS: "dev@localhost" },
  };
  for (const [d, v] of Object.entries(vars)) writeDevVars(resolve(root, d), v);
}

export function writeDevVars(dir, vars) {
  // dotenv: single quotes are literal (needed for JSON values); double quotes otherwise.
  const q = (v) => (v.includes('"') ? `'${v}'` : `"${v}"`);
  const body = Object.entries(vars).map(([k, v]) => `${k}=${q(String(v))}`).join("\n") + "\n";
  writeFileSync(resolve(dir, ".dev.vars"), body, { mode: 0o600 });
}

/** Local secrets for scripts (register, smoke tests). Never printed. */
export function localSecrets(root) {
  return JSON.parse(readFileSync(resolve(root, ".local/secrets.json"), "utf8"));
}
