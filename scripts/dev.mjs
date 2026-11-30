#!/usr/bin/env node
// Local dev: everything runs on this machine with wrangler dev (Miniflare) and Vite. No cloud account needed.
// - Writes .dev.vars per Worker (local URLs, local signing key, local client secrets). These are gitignored.
// - Applies D1 migrations to the shared local state directory.
// - Starts one `wrangler dev` per Worker on fixed ports; service bindings resolve through the local dev registry.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { bootstrapLocal } from "./local-bootstrap.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const STATE_ROOT = resolve(root, ".wrangler/state");
const stateDir = (name) => resolve(STATE_ROOT, name);

export const WORKERS = [
  // `state` is the local persistence dir. Registry and admin share one so they see the same `almanac` D1.
  { name: "almanac-registry", dir: "platform/api", port: 8787, state: "almanac" },
  { name: "almanac-admin", dir: "platform/admin", port: 8788, state: "almanac" },
  { name: "sales-quote", dir: "services/quote-service", port: 8791, state: "sales-quote" },
  { name: "sales-agent", dir: "services/agent-service", port: 8792, state: "sales-agent" },
  { name: "sales-tco", dir: "services/tco-service", port: 8793, state: "sales-tco" },
  { name: "sales-proposal", dir: "services/proposal-service", port: 8794, state: "sales-proposal" },
  { name: "partner-portal", dir: "portals/partner-portal", port: 8801, state: "partner-portal" },
  { name: "seller-portal", dir: "portals/seller-portal", port: 8802, state: "seller-portal" },
  { name: "proposal-portal", dir: "portals/proposal-portal", port: 8804, state: "proposal-portal" },
];

function run(cmd, args, cwd) {
  const r = spawnSync(cmd, args, { cwd: resolve(root, cwd ?? "."), stdio: "inherit", shell: false });
  if (r.status !== 0) {
    console.error(`[dev] ${cmd} ${args.join(" ")} failed`);
    process.exit(r.status ?? 1);
  }
}

const once = process.argv.includes("--setup-only");

// 1. Build shared packages and web assets once (watchers keep them fresh afterwards).
run("npm", ["run", "build", "-w", "@purplestar/tokens", "-w", "@purplestar/a2ui-react", "--if-present"]);
run("npm", ["run", "build", "-w", "@almanac/web", "-w", "@purplestar/partner-portal", "-w", "@purplestar/seller-portal", "--if-present"]);
run("node", ["scripts/stage-api-assets.mjs"]);

// 2. Local D1 migrations (shared state dir, so registry and admin see the same database).
if (existsSync(resolve(root, "platform/migrations")) ) {
  run("npx", ["wrangler", "d1", "migrations", "apply", "almanac", "--local", "--persist-to", stateDir("almanac")], "platform/api");
}
if (existsSync(resolve(root, "services/quote-service/migrations"))) {
  run("npx", ["wrangler", "d1", "migrations", "apply", "quotes", "--local", "--persist-to", stateDir("sales-quote")], "services/quote-service");
}

// 3. Local secrets and clients (.dev.vars), never printed.
await bootstrapLocal({ root, stateDir, workers: WORKERS });

if (once) process.exit(0);

// 4. Start everything.
const procs = [];
const color = ["36", "35", "33", "32", "34", "31"];
for (const [i, w] of WORKERS.entries()) {
  // Stagger starts: concurrent workerd boots contend on the shared dev registry.
  if (i > 0) await new Promise((r) => setTimeout(r, 1500));
  const p = spawn("npx", ["wrangler", "dev", "--port", String(w.port), "--persist-to", stateDir(w.state), "--inspector-port", String(9230 + i), "--show-interactive-dev-session=false"], {
    cwd: resolve(root, w.dir),
    stdio: ["ignore", "pipe", "pipe"],
  });
  const tag = `\x1b[${color[i % color.length]}m[${w.name}]\x1b[0m `;
  const out = (d) => process.stdout.write(d.toString().split("\n").filter(Boolean).map((l) => tag + l).join("\n") + "\n");
  p.stdout.on("data", out);
  p.stderr.on("data", out);
  procs.push(p);
}
for (const ws of ["@almanac/web", "@purplestar/partner-portal", "@purplestar/seller-portal"]) {
  procs.push(spawn("npm", ["run", "dev", "-w", ws], { cwd: root, stdio: ["ignore", "ignore", "inherit"] }));
}

console.log("\n[dev] Local URLs:");
for (const w of WORKERS) console.log(`  ${w.name.padEnd(18)} http://localhost:${w.port}`);
console.log("");

const stop = () => { for (const p of procs) p.kill("SIGINT"); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
