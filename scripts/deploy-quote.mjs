// Demo moment 3 ("Ship once"): deploy only the quote service, optionally flipping the power and space flag,
// then wait until the live service reports the expected version. No portal is built or deployed.
//
//   npm run deploy:quote                      deploy with the flag as set in services/quote-service/wrangler.jsonc
//   npm run deploy:quote -- --power-space on  deploy with "Power and space" on  (POWER_SPACE_VERSION in version.ts)
//   npm run deploy:quote -- --power-space off deploy with it off again          (BASE_VERSION)
//
// The flag given here applies to this deploy only. The next Workers Build of sales-quote uses wrangler.jsonc again.
// If ALMANAC_REGISTRATION_KEY is set in the environment, the new version is also registered with Almanac.
// The key is never printed.
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { root } from "./smoke/lib.mjs";

const CONFIG = "services/quote-service/wrangler.jsonc";
const args = process.argv.slice(2);
const flagArg = args.includes("--power-space") ? args[args.indexOf("--power-space") + 1] : undefined;
if (flagArg !== undefined && !["on", "off"].includes(flagArg)) {
  console.error("Usage: npm run deploy:quote [-- --power-space on|off]");
  process.exit(1);
}

const configText = readFileSync(`${root}/${CONFIG}`, "utf8");
const fromConfig = /"FEATURE_POWER_SPACE"\s*:\s*"true"/.test(configText);
const powerSpace = flagArg === undefined ? fromConfig : flagArg === "on";
const versionTs = readFileSync(`${root}/services/quote-service/src/version.ts`, "utf8");
const versionOf = (name) => new RegExp(`${name} = "([^"]+)"`).exec(versionTs)?.[1];
const expected = powerSpace ? versionOf("POWER_SPACE_VERSION") : versionOf("BASE_VERSION");
const publicUrl = /"PUBLIC_URL"\s*:\s*"([^"]+)"/.exec(configText)?.[1];
if (!publicUrl) { console.error(`PUBLIC_URL not found in ${CONFIG}`); process.exit(1); }

console.log(`Deploying sales-quote only, power and space ${powerSpace ? "ON" : "OFF"} (expect version ${expected})…`);
const deployArgs = ["wrangler", "deploy", "--config", CONFIG];
if (flagArg !== undefined) deployArgs.push("--var", `FEATURE_POWER_SPACE:${powerSpace}`);
const deploy = spawnSync("npx", deployArgs, { cwd: root, stdio: "inherit" });
if (deploy.status !== 0) process.exit(deploy.status ?? 1);

let live = "";
for (let i = 0; i < 20; i++) {
  try { live = (await (await fetch(`${publicUrl}/health`, { cache: "no-store" })).json()).version; } catch { /* retry */ }
  if (live === expected) break;
  await new Promise((r) => setTimeout(r, 1500));
}
if (live !== expected) { console.error(`Live version is ${live || "unknown"}, expected ${expected}.`); process.exit(1); }
console.log(`Live: ${publicUrl} reports version ${live}.`);

if (process.env.ALMANAC_REGISTRATION_KEY) {
  const almanac = JSON.parse(readFileSync(`${root}/almanac.config.json`, "utf8")).platformUrl;
  execFileSync("npm", ["run", "register", "-w", "services/quote-service"], {
    cwd: root, stdio: "inherit",
    env: { ...process.env, ALMANAC_URL: almanac, ALMANAC_SERVICE_ID: "sales.quote", PUBLIC_URL: publicUrl },
  });
} else {
  console.log("Not registered with Almanac (ALMANAC_REGISTRATION_KEY not set). The portals don't need it: reload them now.");
}
