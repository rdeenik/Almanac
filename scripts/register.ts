#!/usr/bin/env tsx
// Post-deploy registration with Almanac. Workers have no startup hook, so each service's Workers Builds deploy
// command is `npx wrangler deploy && npm run register -w <service>`.
//
// Reads ALMANAC_URL, ALMANAC_SERVICE_ID, ALMANAC_REGISTRATION_KEY and PUBLIC_URL from the environment.
// Never logs the key or the Authorization header. A failed registration exits non-zero (loud in the build log),
// but the service is already deployed and keeps running.
//
// Locally: `npm run register -w services/quote-service -- --local` reads the local key from .local/secrets.json.

import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL: Record<string, { url: string }> = { "sales.quote": { url: "http://localhost:8791" }, "sales.agent": { url: "http://localhost:8792" } };

function config() {
  const local = process.argv.includes("--local");
  if (local) {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8"));
    const id = process.env.ALMANAC_SERVICE_ID ?? ({ "@purplestar/quote-service": "sales.quote", "@purplestar/agent-service": "sales.agent" } as Record<string, string>)[pkg.name];
    if (!id || !LOCAL[id]) throw new Error("Set ALMANAC_SERVICE_ID for --local");
    const secrets = JSON.parse(readFileSync(resolve(root, ".local/secrets.json"), "utf8"));
    return { almanac: process.env.ALMANAC_URL ?? "http://localhost:8787", id, key: secrets.registration[id] as string, publicUrl: process.env.PUBLIC_URL ?? LOCAL[id].url };
  }
  const missing = ["ALMANAC_URL", "ALMANAC_SERVICE_ID", "ALMANAC_REGISTRATION_KEY", "PUBLIC_URL"].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing build variables: ${missing.join(", ")}`);
  return { almanac: process.env.ALMANAC_URL!, id: process.env.ALMANAC_SERVICE_ID!, key: process.env.ALMANAC_REGISTRATION_KEY!, publicUrl: process.env.PUBLIC_URL! };
}

async function retry<T>(f: () => Promise<T>, tries = 5): Promise<T> {
  // Right after a deploy the new version can take a few seconds to serve everywhere.
  for (let i = 1; ; i++) {
    try { return await f(); } catch (e) { if (i >= tries) throw e; await new Promise((r) => setTimeout(r, 2000 * i)); }
  }
}

async function main() {
  const c = config();
  const base = c.almanac.replace(/\/$/, "");
  const manifestUrl = `${c.publicUrl.replace(/\/$/, "")}/.well-known/service-manifest.json`;
  const manifest = await retry(async () => {
    const r = await fetch(manifestUrl, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`manifest ${r.status}`);
    return (await r.json()) as { id: string; version: string };
  });
  console.log(`[register] ${c.id}: manifest ${manifest.id} ${manifest.version} at ${manifestUrl}`);
  if (manifest.id !== c.id) throw new Error(`The deployed manifest is ${manifest.id}, not ${c.id}`);

  const existing = await fetch(`${base}/api/v1/services/${c.id}/versions/${manifest.version}`);
  if (existing.ok) console.log(`[register] ${c.id} ${manifest.version} is already registered; sending again (identical content is a no-op)`);

  const res = await fetch(`${base}/api/v1/services/${c.id}/versions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${c.key}` },
    body: JSON.stringify({ manifestUrl }),
  });
  const report = (await res.json().catch(() => ({}))) as { accepted?: boolean; errors?: string[]; warnings?: string[]; compatibleRenderers?: string[]; interfaces?: { type: string; level: string; ok: boolean; summary: string }[]; message?: string };
  console.log(`[register] HTTP ${res.status}${res.status === 200 ? " (already registered, unchanged)" : res.status === 201 ? " (registered)" : ""}`);
  for (const i of report.interfaces ?? []) console.log(`[register]   ${i.type} (${i.level}) ${i.ok ? "ok" : "PROBLEM"}: ${i.summary}`);
  if (report.compatibleRenderers?.length) console.log(`[register]   renders with @purplestar/a2ui-react ${report.compatibleRenderers.join(", ")}`);
  for (const w of report.warnings ?? []) console.log(`[register]   warning: ${w}`);
  for (const e of report.errors ?? []) console.error(`[register]   ERROR: ${e}`);
  if (report.message) console.error(`[register]   ${report.message}`);
  if (res.status !== 200 && res.status !== 201) {
    console.error(`[register] FAILED. The service is deployed and running, but Almanac does not list this version.`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`[register] FAILED: ${e instanceof Error ? e.message : "error"}. The service is deployed and running, but is not registered.`);
  process.exit(1);
});
