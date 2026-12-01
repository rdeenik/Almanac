import { describe, it, expect } from "vitest";
import { CATALOG_SOURCES, materialize, componentShape, versionOf } from "../src/index.js";
import { IMPLEMENTED, COVERAGE, catalogFor } from "../../a2ui-react/src/coverage.js";
import pkg from "../../a2ui-react/package.json" with { type: "json" };
import { CATALOG_IDS, catalogId } from "@purplestar/contracts";

// The renderer's own view of a catalog (Catalog.toJson) reduced to the same shape as the published document.
const implementedShape = (id: string, version: string) => componentShape(catalogFor(id, version)!.toJson() as never);
const fnNames = (doc: { functions?: unknown }) => (Array.isArray(doc.functions) ? doc.functions.map((f: { name: string }) => f.name) : Object.keys(doc.functions ?? {})).sort();

describe("catalog <-> renderer parity", () => {
  for (const src of CATALOG_SOURCES) {
    const doc = materialize(src.doc);
    describe(`${src.name}/v${src.major} ${src.version}`, () => {
      it("has the canonical ID, protocol version 1.0 and a version extension", () => {
        expect(doc.catalogId).toBe(catalogId(src.name, src.major));
        expect(doc.protocolVersion).toBe("1.0");
        expect(versionOf(doc)).toBe(src.version);
      });
      it("matches the renderer's components, props and allowed children", () => {
        const published = componentShape(doc), implemented = implementedShape(doc.catalogId, src.version);
        expect(Object.keys(implemented).sort()).toEqual(Object.keys(published).sort());
        for (const name of Object.keys(published)) {
          expect(implemented[name].props, `${name} props`).toEqual(published[name].props);
          expect(implemented[name].required, `${name} required`).toEqual(published[name].required);
          expect(implemented[name].allowedChildren ?? null, `${name} children`).toEqual(published[name].allowedChildren ?? null);
        }
        expect(fnNames(catalogFor(doc.catalogId, src.version)!.toJson() as never)).toEqual(fnNames(doc));
      });
      it("gives every component agent instructions and keeps extension keys valid", () => {
        for (const [name, def] of Object.entries(doc.components)) {
          expect(def.metadata?.extensions?.purplestar?.instructions, name).toBeTruthy();
          for (const k of Object.keys(def.metadata?.extensions ?? {})) expect(k.startsWith("a2ui_")).toBe(false);
        }
      });
    });
  }
  it("minor versions only add", () => {
    const by = (n: string, v: string) => componentShape(CATALOG_SOURCES.find((s) => s.name === n && s.version === v)!.doc);
    for (const [cat, older, newer] of [["sales", "1.0", "1.1"], ["sales", "1.1", "1.2"], ["core", "1.0", "1.1"]]) {
      const a = by(cat, older), b = by(cat, newer);
      for (const [name, s] of Object.entries(a)) {
        expect(b[name], `${name} in ${newer}`).toBeTruthy();
        for (const p of s.props) expect(b[name].props).toContain(p);
        for (const r of b[name].required) expect(s.required).toContain(r);
      }
    }
  });
  it("package.json declares the coverage the code implements", () => {
    expect(pkg.a2ui.catalogs).toEqual(COVERAGE);
    expect(Object.keys(IMPLEMENTED).sort()).toEqual(Object.values(CATALOG_IDS).sort());
  });
});
