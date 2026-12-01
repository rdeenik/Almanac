import core10 from "../catalogs/core/v1/1.0.json" with { type: "json" };
import sales10 from "../catalogs/sales/v1/1.0.json" with { type: "json" };
import sales11 from "../catalogs/sales/v1/1.1.json" with { type: "json" };
import sales12 from "../catalogs/sales/v1/1.2.json" with { type: "json" };
import core11 from "../catalogs/core/v1/1.1.json" with { type: "json" };
import salesV2_20 from "../catalogs/sales/v2/2.0.json" with { type: "json" };
import { PLATFORM_URL, PLATFORM_URL_TOKEN } from "@purplestar/contracts";

export type CatalogDoc = {
  catalogId: string;
  protocolVersion: string;
  title?: string;
  description?: string;
  instructions?: string;
  metadata?: { extensions?: { purplestar?: { version: string; [k: string]: unknown } } };
  components: Record<string, ComponentDef>;
  functions?: Record<string, unknown>;
  $defs?: Record<string, unknown>;
  [k: string]: unknown;
};
export type ComponentDef = {
  description?: string;
  allowedChildren?: string[];
  allowedParents?: string[];
  allOf?: { properties?: Record<string, unknown>; required?: string[] }[];
  metadata?: { extensions?: { purplestar?: { instructions?: string; since?: string } } };
};

/** Catalog sources with `{{PLATFORM_URL}}` templates. Frozen copies live in a2ui/catalogs/. */
export const CATALOG_SOURCES: { name: string; major: number; version: string; doc: CatalogDoc }[] = [
  { name: "core", major: 1, version: "1.0", doc: core10 as unknown as CatalogDoc },
  { name: "sales", major: 1, version: "1.0", doc: sales10 as unknown as CatalogDoc },
  { name: "sales", major: 1, version: "1.1", doc: sales11 as unknown as CatalogDoc },
  { name: "sales", major: 1, version: "1.2", doc: sales12 as unknown as CatalogDoc },
  { name: "core", major: 1, version: "1.1", doc: core11 as unknown as CatalogDoc },
  { name: "sales", major: 2, version: "2.0", doc: salesV2_20 as unknown as CatalogDoc },
];

/** Replace the `{{PLATFORM_URL}}` token. */
export function materialize<T>(doc: T, platformUrl: string = PLATFORM_URL): T {
  return JSON.parse(JSON.stringify(doc).split(PLATFORM_URL_TOKEN).join(platformUrl.replace(/\/$/, "")));
}

export const versionOf = (doc: CatalogDoc) => doc.metadata?.extensions?.purplestar?.version ?? "0.0";

/** Compare "1.10" > "1.9". */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

export function latestCatalog(name: string, major: number, platformUrl?: string): CatalogDoc | undefined {
  const versions = CATALOG_SOURCES.filter((c) => c.name === name && c.major === major).sort((a, b) => compareVersions(b.version, a.version));
  return versions[0] && materialize(versions[0].doc, platformUrl);
}

export function catalogAt(name: string, major: number, version: string, platformUrl?: string): CatalogDoc | undefined {
  const c = CATALOG_SOURCES.find((s) => s.name === name && s.major === major && s.version === version);
  return c && materialize(c.doc, platformUrl);
}

/** Component names and the props each declares, for parity tests and docs. */
export function componentShape(doc: CatalogDoc) {
  return Object.fromEntries(
    Object.entries(doc.components).map(([name, def]) => {
      // A component is either { allOf: [common, ..., { properties }] } or a flat { properties } object.
      const body = def.allOf ? [...def.allOf].reverse().find((x) => x.properties) : (def as { properties?: Record<string, unknown>; required?: string[] });
      const props = Object.keys(body?.properties ?? {}).filter((p) => p !== "component" && p !== "@checks").sort();
      return [name, { props, required: (body?.required ?? []).filter((p) => p !== "component").sort(), allowedChildren: def.allowedChildren ?? null }];
    }),
  );
}
export * from "./samples.js";
