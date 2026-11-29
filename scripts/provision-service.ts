// Create a service, its client and its credentials on this machine, without any secret ever being shown.
// Writes the same rows the admin would (hashes and 8-character prefixes only) plus audit entries, into the
// remote `almanac` D1. Secrets:
//   - the registration key goes to ~/.config/almanac/registration-<id> (mode 600), for `npm run register`
//     and for the Workers Builds secret ALMANAC_REGISTRATION_KEY (copy it with `pbcopy < <file>`);
//   - with --client-secrets, the service's client ID and secret are piped straight into
//     `wrangler secret put SERVICE_CLIENT_ID / SERVICE_CLIENT_SECRET` for the Worker, never printed.
//
//   npx tsx scripts/provision-service.ts <service-id> --name "..." --team "..." --contact a@b.c --host h.workers.dev \
//     [--persona seller] [--scopes a,b] [--audiences x,y] [--client-secrets <wrangler config>]
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { generateSecret, hashSecret, secretPrefixOf } from "../packages/auth/src/secrets.js";
import { PERSONAS, SCOPES } from "../packages/contracts/src/index.js";

const argv = process.argv.slice(2);
const id = argv.find((a: string) => !a.startsWith("--") && argv[argv.indexOf(a) - 1]?.startsWith("--") !== true);
const opt = (k: string) => (argv.includes(`--${k}`) ? argv[argv.indexOf(`--${k}`) + 1] : undefined);
const list = (k: string) => (opt(k) ? opt(k)!.split(",").map((s: string) => s.trim()).filter(Boolean) : []);
const fail = (m: string): never => { console.error(m); process.exit(1); throw new Error(m); };

if (!id || !/^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$/.test(id)) fail("Usage: npx tsx scripts/provision-service.ts <service-id> --name ... --team ... --contact ... --host ...");
const name = opt("name") ?? fail("--name is required");
const team = opt("team") ?? fail("--team is required");
const contact = opt("contact") ?? fail("--contact is required");
const host = (opt("host") ?? fail("--host is required")).toLowerCase();
const persona = opt("persona") ?? "seller";
const scopes = list("scopes"), audiences = list("audiences");
const clientConfig = opt("client-secrets");
if (!/^[a-z0-9.-]+$/.test(host)) fail("--host must be a hostname");
if (!(PERSONAS as readonly string[]).includes(persona)) fail(`--persona must be one of ${PERSONAS.join(", ")}`);
for (const s of scopes) if (!(SCOPES as readonly string[]).includes(s)) fail(`Unknown scope ${s}`);
if (clientConfig && !existsSync(clientConfig)) fail(`No wrangler config at ${clientConfig}`);

const q = (v: string) => `'${v.replace(/'/g, "''")}'`;
const d1 = (sql: string) =>
  JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "almanac", "--remote", "--config", "platform/admin/wrangler.jsonc", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;

const domain = id.split(".")[0];
if (!d1(`SELECT name FROM domains WHERE name = ${q(domain)}`)[0]) fail(`Domain ${domain} is not allowed. Add it in the admin first.`);
if (d1(`SELECT id FROM services WHERE id = ${q(id)}`)[0]) fail(`Service ${id} already exists.`);
if (d1(`SELECT id FROM clients WHERE id = ${q(id)}`)[0]) fail(`Client ${id} already exists.`);

const actor = `cli:${process.env.USER ?? "local"}`;
const now = new Date();
const at = now.toISOString();
const expires = new Date(now.getTime() + 90 * 86400_000).toISOString();
const regKey = generateSecret("svc");
const clientSecret = generateSecret("app"); // service client secrets use the app_ prefix, like the admin
const cred = async (type: string, secret: string) =>
  `INSERT INTO credentials (id, type, subject_id, prefix, hash, created_by, created_at, expires_at) VALUES (${q(crypto.randomUUID())}, ${q(type)}, ${q(id)}, ${q(secretPrefixOf(secret))}, ${q(await hashSecret(secret))}, ${q(actor)}, ${q(at)}, ${q(expires)});` +
  ` INSERT INTO audit_log (at, actor, action, subject, details) VALUES (${q(at)}, ${q(actor)}, 'credential.issue', ${q(id)}, ${q(JSON.stringify({ type, prefix: secretPrefixOf(secret), expires_at: expires, via: "provision-service" }))});`;

// Store the registration key first, so a key is never live in D1 without being stored here.
const regFile = resolve(homedir(), `.config/almanac/registration-${id}`);
mkdirSync(dirname(regFile), { recursive: true, mode: 0o700 });
writeFileSync(regFile, regKey, { mode: 0o600 });
chmodSync(regFile, 0o600);

d1(
  `INSERT INTO services (id, name, domain, owner_team, contact_email, allowed_host, status, created_at) VALUES (${q(id)}, ${q(name)}, ${q(domain)}, ${q(team)}, ${q(contact)}, ${q(host)}, 'active', ${q(at)});` +
  ` INSERT INTO audit_log (at, actor, action, subject, details) VALUES (${q(at)}, ${q(actor)}, 'service.create', ${q(id)}, ${q(JSON.stringify({ name, owner_team: team, allowed_host: host, via: "provision-service" }))});` +
  ` INSERT INTO clients (id, type, name, persona, scopes, audiences, sandbox, status, created_by, created_at) VALUES (${q(id)}, 'service', ${q(name)}, ${q(persona)}, ${q(JSON.stringify(scopes))}, ${q(JSON.stringify(audiences))}, 0, 'active', ${q(actor)}, ${q(at)});` +
  ` INSERT INTO audit_log (at, actor, action, subject, details) VALUES (${q(at)}, ${q(actor)}, 'client.create', ${q(id)}, ${q(JSON.stringify({ type: "service", persona, scopes, audiences, sandbox: false }))});` +
  (await cred("service_registration", regKey)) + (clientConfig ? await cred("service", clientSecret) : ""),
);
console.log(`Created ${id} (host ${host}, client persona ${persona}${scopes.length ? `, scopes ${scopes.join(" ")}` : ""}${audiences.length ? `, audiences ${audiences.join(" ")}` : ""}).`);
console.log(`Registration key ${secretPrefixOf(regKey)}… stored in ~/.config/almanac/registration-${id} (mode 600).`);

if (clientConfig) {
  const put = (key: string, value: string) => execFileSync("npx", ["wrangler", "secret", "put", key, "--config", clientConfig], { input: value, stdio: ["pipe", "ignore", "inherit"] });
  put("SERVICE_CLIENT_ID", id);
  put("SERVICE_CLIENT_SECRET", clientSecret);
  console.log(`Client secret ${secretPrefixOf(clientSecret)}… stored as Worker secrets SERVICE_CLIENT_ID and SERVICE_CLIENT_SECRET (${clientConfig}).`);
}
