#!/usr/bin/env node
// First deploy of every Worker, in an order that satisfies the service bindings:
//   1. almanac-registry (env bootstrap: no service bindings yet)
//   2. sales-quote            binds ALMANAC
//   3. sales-agent            binds ALMANAC, QUOTE_SERVICE
//   4. almanac-registry       full config, binds SALES_QUOTE and SALES_AGENT
//   5. almanac-admin
//   6. partner-portal, seller-portal   bind ALMANAC, SALES_QUOTE, SALES_AGENT
//   7. sales-tco, sales-proposal, then proposal-portal (binds PROPOSAL_SERVICE). sales-quote binds TCO_SERVICE, so on a
//      brand-new account deploy sales-tco before re-deploying sales-quote.
// After this, every Worker exists and Workers Builds deploys each one independently on push.
// Needs `npx wrangler login` (or CLOUDFLARE_API_TOKEN). Prints no secret.
import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const run = (label, cmd, args) => {
  if (only.length && !only.includes(label)) return;
  console.log(`\n[deploy] ${label}: ${cmd} ${args.join(" ")}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: "inherit" });
  if (r.status !== 0) { console.error(`[deploy] ${label} failed. Fix it and re-run: node scripts/deploy-first.mjs ${label}`); process.exit(1); }
};
const deploy = (label, config, extra = []) => run(label, "npx", ["wrangler", "deploy", "--config", config, ...extra]);

run("build", "npm", ["run", "build"]);
run("stage", "node", ["scripts/stage-api-assets.mjs"]);
deploy("registry-bootstrap", "platform/api/wrangler.jsonc", ["--env", "bootstrap"]);
deploy("quote", "services/quote-service/wrangler.jsonc");
deploy("agent", "services/agent-service/wrangler.jsonc");
deploy("registry", "platform/api/wrangler.jsonc");
deploy("admin", "platform/admin/wrangler.jsonc");
deploy("partner", "portals/partner-portal/wrangler.jsonc");
deploy("seller", "portals/seller-portal/wrangler.jsonc");
deploy("tco", "services/tco-service/wrangler.jsonc");
deploy("proposal", "services/proposal-service/wrangler.jsonc");
deploy("proposal-portal", "portals/proposal-portal/wrangler.jsonc");
console.log("\n[deploy] all Workers deployed.");
