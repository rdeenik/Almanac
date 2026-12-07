import config from "../../../almanac.config.json" with { type: "json" };

/** Canonical platform URL. Catalog IDs are permanent URIs built from it. */
export const PLATFORM_URL: string = config.platformUrl.replace(/\/$/, "");
export const PLATFORM_URL_TOKEN = "{{PLATFORM_URL}}";

export const catalogId = (name: string, major: number, base: string = PLATFORM_URL) =>
  `${base}/a2ui/catalogs/${name}/v${major}/catalog.json`;

export const CATALOG_IDS = {
  core: catalogId("core", 1),
  sales: catalogId("sales", 1),
  salesV2: catalogId("sales", 2),
} as const;

/** Parse a catalog ID (or alias) into name and major, independent of host. */
export function parseCatalogId(id: string): { base: string; name: string; major: number } | null {
  const m = /^(.*)\/a2ui\/catalogs\/([a-z][a-z0-9-]*)\/v(\d+)\/catalog\.json$/.exec(id);
  return m ? { base: m[1], name: m[2], major: Number(m[3]) } : null;
}

/** Map an alias to its canonical ID. Unknown IDs are returned as is. */
export function canonicalCatalogId(id: string, aliases: Record<string, string> = {}): string {
  return aliases[id] ?? id;
}

/** Themes in @purplestar/tokens (kept equal by a test in platform/core). */
export const THEME_NAMES = ["helix", "command-center", "classic", "proposal", "daylight", "dusk"] as const;
export type ThemeName = (typeof THEME_NAMES)[number];
