#!/usr/bin/env tsx
// Generates an ES256 signing key for Almanac and stores it with `wrangler secret put` on almanac-registry.
// The private key goes straight from memory into wrangler's stdin. It is never printed, logged or written to disk.
//
//   npm run keys:generate              first key
//   npm run keys:generate -- --rotate  new key; the current public key (read from the live JWKS) is kept as
//                                      ALMANAC_SIGNING_KEY_PREVIOUS so tokens signed with it still verify
//
// Needs wrangler to be logged in (npx wrangler login) or CLOUDFLARE_API_TOKEN in the environment.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { generateSigningJwk } from "../packages/auth/src/issue.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const config = resolve(root, "platform/api/wrangler.jsonc");

function secretPut(name: string, value: string): Promise<void> {
  return new Promise((ok, fail) => {
    // stdout/stderr of wrangler only ever mention the secret's name.
    const p = spawn("npx", ["wrangler", "secret", "put", name, "--config", config], { cwd: root, stdio: ["pipe", "inherit", "inherit"] });
    p.on("error", fail);
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`wrangler secret put ${name} exited with ${code}`))));
    p.stdin.end(value);
  });
}

async function main() {
  const rotate = process.argv.includes("--rotate");
  if (rotate) {
    const platformUrl = JSON.parse(readFileSync(resolve(root, "almanac.config.json"), "utf8")).platformUrl.replace(/\/$/, "");
    const res = await fetch(`${platformUrl}/.well-known/jwks.json`);
    if (!res.ok) throw new Error(`Could not read the live JWKS (${res.status}); rotate only when the registry is up`);
    const { keys } = (await res.json()) as { keys: Record<string, unknown>[] };
    const current = keys[0];
    if (!current || "d" in current) throw new Error("Unexpected JWKS content");
    console.log(`[keys] keeping current public key ${String(current.kid).slice(0, 12)}… as ALMANAC_SIGNING_KEY_PREVIOUS`);
    await secretPut("ALMANAC_SIGNING_KEY_PREVIOUS", JSON.stringify(current));
  }
  const jwk = await generateSigningJwk();
  console.log(`[keys] generated ES256 key ${String(jwk.kid).slice(0, 12)}…; storing it as ALMANAC_SIGNING_KEY on almanac-registry`);
  await secretPut("ALMANAC_SIGNING_KEY", JSON.stringify(jwk));
  console.log("[keys] done. The private key was not printed or saved anywhere else.");
  if (rotate) console.log("[keys] After 15 minutes (the token lifetime) you can delete ALMANAC_SIGNING_KEY_PREVIOUS.");
}

main().catch((e) => { console.error(`[keys] ${e instanceof Error ? e.message : "failed"}`); process.exit(1); });
