#!/usr/bin/env tsx
// Freezes catalog versions into a2ui/catalogs/ and packs @purplestar/tokens and @purplestar/a2ui-react into published/.
//
//   npm run release                              release the versions in the sources as they are
//   npm run release -- --bump purplestar-a2ui-react=minor   bump a package version first (patch | minor | major)
//   npm run release -- --dry-run                 show what would be written
//
// Rules (the catalog is a contract):
//  - A frozen catalog version or a published package version never changes. If one already exists with
//    different content, the release fails and NO file is changed.
//  - Versions that already exist with identical content are left alone. If nothing is new, the release fails
//    ("nothing to release"), also without changing any file.
//  - All checks and packing happen in a temp folder first; files are written only after every check passes.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rel = (p: string) => p.replace(root + "/", "");
const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const readJson = <T = any>(p: string): T => JSON.parse(readFileSync(p, "utf8"));
const TOKEN = "{{PLATFORM_URL}}";

export const PACKAGES = [
  { short: "purplestar-tokens", dir: "packages/tokens" },
  { short: "purplestar-a2ui-react", dir: "packages/a2ui-react" },
] as const;
const CATALOG_SOURCES = [
  { name: "core", major: 1, file: "packages/catalogs/catalogs/core/v1/1.0.json" },
  { name: "sales", major: 1, file: "packages/catalogs/catalogs/sales/v1/1.0.json" },
  { name: "sales", major: 1, file: "packages/catalogs/catalogs/sales/v1/1.1.json" },
  { name: "sales", major: 1, file: "packages/catalogs/catalogs/sales/v1/1.2.json" },
  { name: "core", major: 1, file: "packages/catalogs/catalogs/core/v1/1.1.json" },
  { name: "sales", major: 2, file: "packages/catalogs/catalogs/sales/v2/2.0.json" },
];

type Write = { path: string; content: Buffer | string; why: string };
class ReleaseError extends Error {}

function bump(v: string, kind: string) {
  const [a, b, c] = v.split(".").map(Number);
  if (kind === "major") return `${a + 1}.0.0`;
  if (kind === "minor") return `${a}.${b + 1}.0`;
  if (kind === "patch") return `${a}.${b}.${c + 1}`;
  throw new ReleaseError(`Unknown bump "${kind}". Use patch, minor or major.`);
}

export function planRelease(opts: { bumps?: Record<string, string>; now?: string } = {}) {
  const now = opts.now ?? new Date().toISOString();
  const writes: Write[] = [];
  const unchanged: string[] = [];
  const errors: string[] = [];

  // ---- catalogs ----
  const catIndexPath = join(root, "a2ui/catalogs/index.json");
  const catIndex: { catalogs: { name: string; major: number; version: string; sha256: string; frozenAt: string }[] } =
    existsSync(catIndexPath) ? readJson(catIndexPath) : { catalogs: [] };
  for (const src of CATALOG_SOURCES) {
    const text = readFileSync(join(root, src.file), "utf8");
    const doc = JSON.parse(text);
    const version: string = doc.metadata?.extensions?.purplestar?.version;
    if (!/^\d+\.\d+$/.test(version ?? "")) { errors.push(`${src.file}: metadata.extensions.purplestar.version must be "major.minor"`); continue; }
    if (Number(version.split(".")[0]) !== src.major) { errors.push(`${src.file}: version ${version} is not in major v${src.major}`); continue; }
    if (!String(doc.catalogId).includes(TOKEN)) { errors.push(`${src.file}: catalogId must use the ${TOKEN} token so the frozen file is host-independent`); continue; }
    const canonical = JSON.stringify(doc, null, 2) + "\n";
    const target = join(root, `a2ui/catalogs/${src.name}/v${src.major}/${version}/catalog.json`);
    if (existsSync(target)) {
      if (readFileSync(target, "utf8") === canonical) unchanged.push(`catalog ${src.name}/v${src.major} ${version}`);
      else errors.push(`catalog ${src.name}/v${src.major} ${version} is already frozen with different content. Frozen catalogs never change: add a new minor version (additive changes) or a new major.`);
      continue;
    }
    // A new minor may only add: every component of the previous minor must still exist.
    const prev = catIndex.catalogs.filter((c) => c.name === src.name && c.major === src.major).sort((a, b) => cmp(b.version, a.version))[0];
    if (prev) {
      if (cmp(version, prev.version) <= 0) { errors.push(`catalog ${src.name}/v${src.major} ${version} is not higher than the frozen ${prev.version}`); continue; }
      const prevPath = join(root, `a2ui/catalogs/${src.name}/v${src.major}/${prev.version}/catalog.json`);
      const stagedPrev = writes.find((w) => w.path === prevPath);
      const prevDoc = JSON.parse(stagedPrev ? String(stagedPrev.content) : readFileSync(prevPath, "utf8"));
      const missing = Object.keys(prevDoc.components).filter((k) => !(k in doc.components));
      if (missing.length) { errors.push(`catalog ${src.name}/v${src.major} ${version} removes ${missing.join(", ")}. Minor versions only add; removing needs a new major.`); continue; }
    }
    writes.push({ path: target, content: canonical, why: `freeze catalog ${src.name}/v${src.major} ${version}` });
    catIndex.catalogs.push({ name: src.name, major: src.major, version, sha256: sha256(canonical), frozenAt: now });
  }

  // ---- packages ----
  const tmp = mkdtempSync(join(tmpdir(), "almanac-release-"));
  const pkgJsonWrites: Write[] = [];
  const indexes: Record<string, any> = {};
  try {
    const pkgVersions: Record<string, string> = {};
    for (const p of PACKAGES) {
      const pj = readJson(join(root, p.dir, "package.json"));
      const b = opts.bumps?.[p.short];
      pkgVersions[p.short] = b ? bump(pj.version, b) : pj.version;
      if (b) pkgJsonWrites.push({ path: join(root, p.dir, "package.json"), content: JSON.stringify({ ...pj, version: pkgVersions[p.short] }, null, 2) + "\n", why: `bump ${pj.name} ${pj.version} -> ${pkgVersions[p.short]}` });
    }
    for (const p of PACKAGES) {
      const pjPath = join(root, p.dir, "package.json");
      const original = readFileSync(pjPath, "utf8");
      const pj = JSON.parse(original);
      const version = pkgVersions[p.short];
      const target = join(root, `published/${p.short}/${version}.tgz`);
      const idxPath = join(root, `published/${p.short}/index.json`);
      const idx = existsSync(idxPath) ? readJson(idxPath) : { name: pj.name, versions: {} as Record<string, any> };

      // Pack with the (possibly bumped) version, then put package.json back exactly as it was.
      const out = join(tmp, p.short);
      mkdirSync(out, { recursive: true });
      if (version !== pj.version) writeFileSync(pjPath, JSON.stringify({ ...pj, version }, null, 2) + "\n");
      let packed: { filename: string; integrity: string }[];
      try {
        packed = JSON.parse(execFileSync("npm", ["pack", "-w", p.dir, "--pack-destination", out, "--json"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }));
      } finally {
        if (version !== pj.version) writeFileSync(pjPath, original);
      }
      const tgz = readFileSync(join(out, packed[0].filename));
      if (existsSync(target)) {
        if (sha256(readFileSync(target)) === sha256(tgz)) unchanged.push(`${pj.name} ${version}`);
        else errors.push(`${pj.name} ${version} is already published with different content. Published packages never change: bump the version (npm run release -- --bump ${p.short}=patch).`);
        continue;
      }
      writes.push({ path: target, content: tgz, why: `publish ${pj.name} ${version}` });
      idx.versions[version] = {
        tarball: `${TOKEN}/packages/${p.short}/${version}.tgz`,
        sha256: sha256(tgz),
        integrity: packed[0].integrity,
        peerDependencies: pj.peerDependencies ?? {},
        ...(pj.a2ui ? { a2ui: pj.a2ui } : {}),
        releasedAt: now,
      };
      idx.latest = Object.keys(idx.versions).sort(cmpSemver).at(-1);
      indexes[p.short] = idx;
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  if (writes.length) {
    for (const [short, idx] of Object.entries(indexes)) writes.push({ path: join(root, `published/${short}/index.json`), content: JSON.stringify(idx, null, 2) + "\n", why: `index ${idx.name}` });
    if (writes.some((w) => w.path.includes("/a2ui/catalogs/"))) {
      catIndex.catalogs.sort((a, b) => a.name.localeCompare(b.name) || a.major - b.major || cmp(a.version, b.version));
      writes.push({ path: catIndexPath, content: JSON.stringify(catIndex, null, 2) + "\n", why: "catalog index" });
    }
    const all = PACKAGES.map((p) => ({ short: p.short, name: readJson(join(root, p.dir, "package.json")).name, index: `${TOKEN}/packages/${p.short}/index.json` }));
    writes.push({ path: join(root, "published/index.json"), content: JSON.stringify({ packages: all }, null, 2) + "\n", why: "package list" });
    writes.push(...pkgJsonWrites);
  }
  return { writes, unchanged, errors };
}

function cmp(a: string, b: string) {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d; }
  return 0;
}
const cmpSemver = cmp;

export function main(argv: string[]) {
  const bumps: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) if (argv[i] === "--bump") { const [k, v] = (argv[++i] ?? "").split("="); bumps[k.startsWith("purplestar-") ? k : `purplestar-${k}`] = v; }
  for (const k of Object.keys(bumps)) if (!PACKAGES.some((p) => p.short === k)) throw new ReleaseError(`Unknown package "${k}". Use one of: ${PACKAGES.map((p) => p.short).join(", ")}`);
  const dry = argv.includes("--dry-run");

  console.log("[release] building packages");
  for (const p of PACKAGES) execFileSync("npm", ["run", "build", "-w", p.dir], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });
  const { writes, unchanged, errors } = planRelease({ bumps });

  for (const u of unchanged) console.log(`[release] already released, unchanged: ${u}`);
  if (errors.length) {
    for (const e of errors) console.error(`[release] ERROR ${e}`);
    console.error("[release] failed. No files were changed.");
    return 1;
  }
  if (!writes.some((w) => /\.tgz$|catalog\.json$/.test(w.path))) {
    console.error("[release] nothing to release: every version already exists. Bump a version or add a catalog version. No files were changed.");
    return 1;
  }
  for (const w of writes) {
    console.log(`[release] ${dry ? "would write" : "write"} ${rel(w.path)}  (${w.why})`);
    if (!dry) { mkdirSync(dirname(w.path), { recursive: true }); writeFileSync(w.path, w.content); }
  }
  if (!dry) console.log("[release] done. Commit a2ui/catalogs/ and published/.");
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exit(main(process.argv.slice(2))); }
  catch (e) { console.error(`[release] ${e instanceof Error ? e.message : e}`); console.error("[release] failed. No files were changed."); process.exit(1); }
}
