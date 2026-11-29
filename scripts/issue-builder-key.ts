// Issue a builder key on this machine and store it straight in a private file, so it never has to be copied
// from the admin page. Only the SHA-256 hash and the first 8 characters go to D1, exactly like the admin does.
// The key itself is never printed. Its first use revokes the builder's older keys (supersession).
//
//   npx tsx scripts/issue-builder-key.ts <builder-id> [--out ~/.config/almanac/builder-key]
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { generateSecret, hashSecret, secretPrefixOf } from "../packages/auth/src/secrets.js";

const args = process.argv.slice(2);
const builderId = args.find((a: string) => !a.startsWith("--"));
const outArg = args.includes("--out") ? args[args.indexOf("--out") + 1] : "~/.config/almanac/builder-key";
const out = resolve(outArg.replace(/^~(?=\/)/, homedir()));
if (!builderId || !/^[a-z0-9][a-z0-9-]{1,40}$/.test(builderId)) {
  console.error("Usage: npx tsx scripts/issue-builder-key.ts <builder-id> [--out <file>]");
  process.exit(1);
}

const d1 = (sql: string) =>
  JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "almanac", "--remote", "--config", "platform/admin/wrangler.jsonc", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }))[0].results;

const builder = d1(`SELECT id, status FROM builders WHERE id = '${builderId}'`)[0];
if (!builder) { console.error(`No builder "${builderId}". Add it in the admin first.`); process.exit(1); }
if (builder.status !== "active") { console.error(`Builder "${builderId}" is ${builder.status}.`); process.exit(1); }

const secret = generateSecret("bld");
const now = new Date();
const createdAt = now.toISOString();
const expiresAt = new Date(now.getTime() + 30 * 86400_000).toISOString();
const id = crypto.randomUUID();
const prefix = secretPrefixOf(secret);
const hash = await hashSecret(secret);
const actor = `cli:${process.env.USER ?? "local"}`;
const details = JSON.stringify({ type: "builder", prefix, expires_at: expiresAt, via: "issue-builder-key" }).replace(/'/g, "''");

// Write the file first, so a key is never live in D1 without being stored here.
mkdirSync(dirname(out), { recursive: true, mode: 0o700 });
writeFileSync(out, secret, { mode: 0o600 });
chmodSync(out, 0o600);

d1(
  `INSERT INTO credentials (id, type, subject_id, prefix, hash, created_by, created_at, expires_at) VALUES ('${id}', 'builder', '${builderId}', '${prefix}', '${hash}', '${actor}', '${createdAt}', '${expiresAt}');` +
  ` INSERT INTO audit_log (at, actor, action, subject, details) VALUES ('${createdAt}', '${actor}', 'credential.issue', '${builderId}', '${details}');`,
);
console.log(`Issued builder key ${prefix}… for ${builderId}, valid until ${expiresAt.slice(0, 10)}. Stored in ${outArg} (mode 600).`);
