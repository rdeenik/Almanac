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

// Backoff: exponential with full jitter (base 5 s, cap 60 s), honouring Retry-After, within a total budget. Builds
// deploy in no fixed order, so right after a deploy Almanac may not yet read the manifest (the new version is still
// spreading, or the registry itself is mid-deploy). Waiting a few minutes at a slowly growing interval covers that
// without hammering the API, and the jitter keeps several services that deploy together from retrying in step.
const BASE_MS = 5_000, CAP_MS = 60_000, BUDGET_MS = Number(process.env.REGISTER_WAIT_SECONDS ?? 360) * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const backoff = (attempt: number) => Math.round(Math.random() * Math.min(CAP_MS, BASE_MS * 2 ** (attempt - 1))) + 1000;
function retryAfter(r: Response): number | null {
  const v = r.headers.get("retry-after");
  if (!v) return null;
  const s = Number(v);
  const ms = Number.isFinite(s) ? s * 1000 : Date.parse(v) - Date.now();
  return ms > 0 ? Math.min(ms, CAP_MS * 2) : null;
}

type Report = { accepted?: boolean; errors?: (string | { message?: string })[]; warnings?: string[]; compatibleRenderers?: string[]; interfaces?: { type: string; level: string; ok: boolean; summary: string }[]; message?: string };
const text = (e: string | { message?: string }) => (typeof e === "string" ? e : e.message ?? JSON.stringify(e));

/**
 * Worth trying again: Almanac is busy or down (429, 5xx), or it answered 422 only because it could not read the
 * manifest yet (not deployed everywhere, or an older registry or service version answered). A manifest that was read
 * and rejected, a wrong key (401/403) or a changed version (409) fails at once.
 */
function transient(status: number, report: Report): boolean {
  if (status === 429 || status >= 500) return true;
  if (status !== 422) return false;
  const errors = (report.errors ?? []).map(text);
  return errors.length > 0 && errors.every((e) => /^Manifest: .*(returned (401|403|404|408|425|429|5\d\d)|could not be fetched|is not JSON)/.test(e));
}

async function main() {
  const c = config();
  const base = c.almanac.replace(/\/$/, "");
  const manifestUrl = `${c.publicUrl.replace(/\/$/, "")}/.well-known/service-manifest.json`;
  // The manifest is served only to Almanac (with its discovery token), so Almanac reads it; this script only asks.
  // Retries (with backoff) while Almanac is busy or can't read the manifest yet; see transient().
  console.log(`[register] ${c.id}: asking Almanac to read ${manifestUrl}`);
  const started = Date.now();
  let last: { res: Response; report: Report } | null = null;
  for (let attempt = 1; ; attempt++) {
    let why: string, wait: number | null = null;
    try {
      const res = await fetch(`${base}/api/v1/services/${c.id}/versions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${c.key}` },
        body: JSON.stringify({ manifestUrl }),
        signal: AbortSignal.timeout(30_000),
      });
      last = { res, report: (await res.json().catch(() => ({}))) as Report };
      if (!transient(res.status, last.report)) break;
      why = res.status === 422 ? (last.report.errors ?? []).map(text).join("; ") : `Almanac answered ${res.status}`;
      wait = retryAfter(res);
    } catch (e) {
      last = null;
      why = e instanceof Error ? e.message : "network error";
    }
    wait ??= backoff(attempt);
    if (Date.now() - started + wait > BUDGET_MS) {
      console.error(`[register] gave up after ${attempt} attempts in ${Math.round((Date.now() - started) / 1000)} s.`);
      if (last) break; // show Almanac's last answer
      throw new Error(why);
    }
    console.log(`[register] attempt ${attempt}: ${why}. Trying again in ${Math.round(wait / 1000)} s.`);
    await sleep(wait);
  }
  const { res, report } = last;
  console.log(`[register] HTTP ${res.status}${res.status === 200 ? " (already registered, unchanged)" : res.status === 201 ? " (registered)" : ""}`);
  for (const i of report.interfaces ?? []) console.log(`[register]   ${i.type} (${i.level}) ${i.ok ? "ok" : "PROBLEM"}: ${i.summary}`);
  if (report.compatibleRenderers?.length) console.log(`[register]   renders with @purplestar/a2ui-react ${report.compatibleRenderers.join(", ")}`);
  for (const w of report.warnings ?? []) console.log(`[register]   warning: ${w}`);
  for (const e of report.errors ?? []) console.error(`[register]   ERROR: ${text(e)}`);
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
