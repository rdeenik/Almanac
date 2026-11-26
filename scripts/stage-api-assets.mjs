#!/usr/bin/env node
// Copies frozen, served-as-is files into the registry Worker's asset directory under /_files/.
// The Worker reads them through the ASSETS binding (substituting {{PLATFORM_URL}} where needed).
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(root, "platform/api/dist-assets/_files");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const dir of ["a2ui/catalogs", "published", "skills", "schemas"]) {
  const src = resolve(root, dir);
  if (existsSync(src)) cpSync(src, resolve(out, dir), { recursive: true });
}
console.log("[stage] copied catalogs, packages, skills and schemas into platform/api/dist-assets/_files");
