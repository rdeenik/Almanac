#!/usr/bin/env node
// Repo rules that a typechecker can't catch. Fails with a list of findings.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, relative, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SKIP = new Set(["node_modules", "dist", "dist-assets", ".wrangler", ".git", "published", "coverage", "handoff"]);
function* walk(dir) {
  for (const e of readdirSync(dir)) {
    if (SKIP.has(e)) continue;
    const p = join(dir, e);
    const s = statSync(p);
    if (s.isDirectory()) yield* walk(p);
    else yield p;
  }
}
const findings = [];
const add = (file, line, msg) => findings.push(`${relative(root, file)}:${line}  ${msg}`);
const code = /\.(ts|tsx|js|mjs|css)$/;

for (const file of walk(root)) {
  if (!code.test(file)) continue;
  const rel = relative(root, file);
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  // 1. No raw hex colors outside the token source files (and this script). Compiled Tailwind output
  //    (platform/*/src/generated/) is a build artifact of the Tailwind palette, not hand-written styling.
  if (!rel.startsWith("packages/tokens/tokens/") && rel !== "scripts/lint-rules.mjs" && !rel.includes(".test.") && !/^platform\/[^/]+\/src\/generated\//.test(rel)) {
    lines.forEach((l, i) => {
      if (/(["'\s:(,])#[0-9a-fA-F]{3,8}\b/.test(l) && !/^\s*(\/\/|\*)/.test(l)) add(file, i + 1, "raw hex color (use a token)");
    });
  }
  // 2. Portals contain no pricing logic and no margin/discount words.
  if (rel.startsWith("portals/") && !rel.includes(".test.")) {
    lines.forEach((l, i) => {
      // CSS layout properties (margin, margin-top, ...) are styling, not pricing.
      const words = file.endsWith(".css") ? l.replace(/\bmargin(-[a-z]+)?\s*:/gi, "") : l;
      if (/\b(margin|discount)\b/i.test(words)) add(file, i + 1, "pricing word in portal source");
      if (/\b(ratePerTb|listRate|volumeBreak|PRICE_|pricePerTb)\b/.test(l)) add(file, i + 1, "pricing logic in portal source");
    });
  }
  // 3. No secret-looking literals anywhere.
  lines.forEach((l, i) => {
    if (/\b(bld|app|svc)_[A-Za-z0-9_-]{40,}\b/.test(l)) add(file, i + 1, "credential-looking literal");
    if (/"d"\s*:\s*"[A-Za-z0-9_-]{40,}"/.test(l)) add(file, i + 1, "private JWK material");
  });
}
if (findings.length) {
  console.error("Repo rule violations:\n" + findings.map((f) => "  " + f).join("\n"));
  process.exit(1);
}
console.log("Repo rules: ok");
