// For Workers that bundle generated token files (sales-tco, proposal-portal): build the tokens only when the output is
// missing (a fresh Workers Builds clone). In local dev, wrangler reruns custom builds on every change; rebuilding here
// would clear dist/ under the other running Workers, so an existing build is left alone.
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const needed = ["dist/index.js", "dist/chart-themes.js", "dist/css/proposal-vars.css"];
if (needed.every((f) => existsSync(resolve(pkg, f)))) process.exit(0);
const r = spawnSync("npm", ["run", "build"], { cwd: pkg, stdio: "inherit" });
process.exit(r.status ?? 1);
