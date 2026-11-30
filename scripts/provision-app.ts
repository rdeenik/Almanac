// Create an app client and its credentials on this machine without any secret ever being shown, then pipe the client
// ID and secret straight into `wrangler secret put APP_CLIENT_ID / APP_CLIENT_SECRET` for the Worker that uses it.
// Writes the same rows the admin would (hash and 8-character prefix only) plus audit entries, into the remote
// `almanac` D1.
//
//   npx tsx scripts/provision-app.ts <client-id> --name "..." --persona customer --scopes a,b --audiences x,y --worker <wrangler config>
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { generateSecret, hashSecret, secretPrefixOf } from "../packages/auth/src/secrets.js";
import { PERSONAS, SCOPES } from "../packages/contracts/src/index.js";

const argv = process.argv.slice(2);
const id = argv[0];
const opt = (k: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : undefined);
const list = (k: string) => (opt(k) ? opt(k)!.split(",").map((s: string) => s.trim()).filter(Boolean) : []);
const fail = (m: string): never => { console.error(m); process.exit(1); throw new Error(m); };

if (!id || !/^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$/.test(id)) fail("Usage: npx tsx scripts/provision-app.ts <client-id> --name ... --persona ... --scopes ... --audiences ... --worker <wrangler config>");
const name = opt("name") ?? fail("--name is required");
const persona = opt("persona") ?? fail("--persona is required");
const worker = opt("worker") ?? fail("--worker is required");
const scopes = list("scopes"), audiences = list("audiences");
if (!(PERSONAS as readonly string[]).includes(persona)) fail(`--persona must be one of ${PERSONAS.join(", ")}`);
for (const s of scopes) if (!(SCOPES as readonly string[]).includes(s)) fail(`Unknown scope ${s}`);
if (!existsSync(worker)) fail(`No wrangler config at ${worker}`);

const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
const d1 = (sql: string) =>
  JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "almanac", "--remote", "--config", "platform/admin/wrangler.jsonc", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;
if (d1(`SELECT id FROM clients WHERE id = ${q(id)}`)[0]) fail(`Client ${id} already exists. Rotate its secret in the admin instead.`);

const actor = `cli:${process.env.USER ?? "local"}`;
const now = new Date();
const at = now.toISOString();
const expires = new Date(now.getTime() + 90 * 86400_000).toISOString();
const secret = generateSecret("app");
const prefix = secretPrefixOf(secret);

// The Worker gets the secret first, so a credential is never live in D1 without a Worker holding it.
const put = (key: string, value: string) => execFileSync("npx", ["wrangler", "secret", "put", key, "--config", worker], { input: value, stdio: ["pipe", "ignore", "inherit"] });
put("APP_CLIENT_ID", id);
put("APP_CLIENT_SECRET", secret);

d1(
  `INSERT INTO clients (id, type, name, persona, scopes, audiences, sandbox, status, created_by, created_at) VALUES (${q(id)}, 'app', ${q(name)}, ${q(persona)}, ${q(JSON.stringify(scopes))}, ${q(JSON.stringify(audiences))}, 0, 'active', ${q(actor)}, ${q(at)});` +
  ` INSERT INTO audit_log (at, actor, action, subject, details) VALUES (${q(at)}, ${q(actor)}, 'client.create', ${q(id)}, ${q(JSON.stringify({ type: "app", persona, scopes, audiences, sandbox: false, via: "provision-app" }))});` +
  ` INSERT INTO credentials (id, type, subject_id, prefix, hash, created_by, created_at, expires_at) VALUES (${q(crypto.randomUUID())}, 'app', ${q(id)}, ${q(prefix)}, ${q(await hashSecret(secret))}, ${q(actor)}, ${q(at)}, ${q(expires)});` +
  ` INSERT INTO audit_log (at, actor, action, subject, details) VALUES (${q(at)}, ${q(actor)}, 'credential.issue', ${q(id)}, ${q(JSON.stringify({ type: "app", prefix, expires_at: expires, via: "provision-app" }))});`,
);
console.log(`Created app ${id} (persona ${persona}${scopes.length ? `, scopes ${scopes.join(" ")}` : ""}${audiences.length ? `, audiences ${audiences.join(" ")}` : ""}).`);
console.log(`Client secret ${prefix}… stored as Worker secrets APP_CLIENT_ID and APP_CLIENT_SECRET (${worker}).`);
