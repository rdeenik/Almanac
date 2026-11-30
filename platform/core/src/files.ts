// Frozen files (catalogs, packages, skills, schemas) are repo files, not rows. The Worker reads them through the
// ASSETS binding; Node tests read them from disk. Both go through this interface.
import { PLATFORM_URL, PLATFORM_URL_TOKEN } from "@purplestar/contracts";
import type { CatalogDoc } from "@purplestar/catalogs";

export interface FileSource {
  /** Path relative to the repo root, for example "a2ui/catalogs/index.json". */
  text(path: string): Promise<string | null>;
  bytes(path: string): Promise<ArrayBuffer | null>;
}

/** ASSETS-backed source. Files are staged under /_files/ by scripts/stage-api-assets.mjs. */
export function assetsFileSource(assets: Fetcher): FileSource {
  const get = async (path: string) => {
    if (path.includes("..")) return null;
    const res = await assets.fetch(new Request(`https://assets.local/_files/${path}`));
    // The SPA fallback answers unknown paths with index.html; only accept non-HTML hits.
    if (!res.ok || (res.headers.get("content-type") ?? "").includes("text/html")) return null;
    return res;
  };
  return {
    async text(path) { return (await get(path))?.text() ?? null; },
    async bytes(path) { return (await get(path))?.arrayBuffer() ?? null; },
  };
}

export const substitute = (text: string, platformUrl: string) => text.split(PLATFORM_URL_TOKEN).join(platformUrl.replace(/\/$/, ""));

export interface FrozenCatalog { name: string; major: number; version: string; sha256: string; frozenAt: string }
export interface PackageVersion {
  tarball: string; sha256: string; integrity: string; releasedAt: string;
  peerDependencies: Record<string, string>;
  a2ui?: { catalogs: Record<string, string>; protocolVersion: string };
}
export interface PackageIndex { name: string; latest: string; versions: Record<string, PackageVersion> }

/**
 * Read access to frozen catalogs and published packages.
 * Catalog documents always carry the canonical catalog IDs (from almanac.config.json), whatever host serves them:
 * a catalog ID is a permanent name, not a location. Links (tarball URLs) use the serving host.
 */
export class Frozen {
  private cache = new Map<string, Promise<unknown>>();
  constructor(private files: FileSource, private linkBase: string, private canonicalBase: string = PLATFORM_URL) {}

  private json<T>(path: string, base: string): Promise<T | null> {
    const key = `${base}|${path}`;
    if (!this.cache.has(key)) this.cache.set(key, this.files.text(path).then((t) => (t == null ? null : JSON.parse(substitute(t, base)))));
    return this.cache.get(key) as Promise<T | null>;
  }

  async catalogs(): Promise<FrozenCatalog[]> {
    return (await this.json<{ catalogs: FrozenCatalog[] }>("a2ui/catalogs/index.json", this.canonicalBase))?.catalogs ?? [];
  }
  async latestMinor(name: string, major: number): Promise<FrozenCatalog | undefined> {
    return (await this.catalogs()).filter((c) => c.name === name && c.major === major).sort((a, b) => cmpVersion(b.version, a.version))[0];
  }
  async catalog(name: string, major: number, version?: string): Promise<CatalogDoc | null> {
    const v = version ?? (await this.latestMinor(name, major))?.version;
    if (!v || !/^\d+\.\d+$/.test(v) || !/^[a-z][a-z0-9-]*$/.test(name)) return null;
    return this.json<CatalogDoc>(`a2ui/catalogs/${name}/v${major}/${v}/catalog.json`, this.canonicalBase);
  }
  async packageNames(): Promise<{ short: string; name: string; index: string }[]> {
    return (await this.json<{ packages: { short: string; name: string; index: string }[] }>("published/index.json", this.linkBase))?.packages ?? [];
  }
  async packageIndex(short: string): Promise<PackageIndex | null> {
    if (!/^[a-z0-9-]+$/.test(short)) return null;
    return this.json<PackageIndex>(`published/${short}/index.json`, this.linkBase);
  }
}

export function cmpVersion(a: string, b: string): number {
  const pa = a.split(/[.-]/).map(Number), pb = b.split(/[.-]/).map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d; }
  return 0;
}

/** Minimal semver range check for the ranges used in this repo: ^x.y.z, ~x.y.z, x.y.z, ||, >=x.y.z. */
export function satisfies(version: string, range: string): boolean {
  return range.split("||").some((part) => {
    const r = part.trim();
    if (r === "*" || r === "") return true;
    const m = /^(\^|~|>=)?(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(r);
    if (!m) return false;
    const [, op, A, B = "0", C = "0"] = m;
    const [a, b, c] = [Number(A), Number(B), Number(C)];
    const [x, y, z] = version.split(".").map(Number);
    const ge = cmpVersion(version, `${a}.${b}.${c}`) >= 0;
    if (op === ">=") return ge;
    if (op === "^") return ge && (a > 0 ? x === a : y === b && (b > 0 || z === c));
    if (op === "~") return ge && x === a && y === b;
    return x === a && y === b && z === c;
  });
}
