import { describe, it, expect } from "vitest";
import { CATALOG_SOURCES, materialize, componentShape, versionOf } from "../src/index.js";
import { IMPLEMENTED, COVERAGE, componentsFor } from "../../a2ui-react/src/coverage.js";
import pkg from "../../a2ui-react/package.json" with { type: "json" };
import { CATALOG_IDS } from "@everpure/contracts";

const zodKeys = (impl: { schema: { shape: Record<string, unknown> } }) => Object.keys(impl.schema.shape).filter((k) => k !== "@checks").sort();

describe("catalog <-> renderer parity", () => {
  for (const src of CATALOG_SOURCES) {
    const doc = materialize(src.doc);
    describe(`${src.name}/v${src.major} ${src.version}`, () => {
      it("has the canonical ID, protocol version 1.0 and a version extension", () => {
        expect(doc.catalogId).toBe(CATALOG_IDS[src.name as keyof typeof CATALOG_IDS]);
        expect(doc.protocolVersion).toBe("1.0");
        expect(versionOf(doc)).toBe(src.version);
      });
      it("matches the renderer's components, props and allowed children", () => {
        const impls = componentsFor(doc.catalogId, src.version)!;
        expect(impls).toBeTruthy();
        const shape = componentShape(doc);
        expect(impls.map((i) => i.name).sort()).toEqual(Object.keys(shape).sort());
        for (const impl of impls) {
          const s = shape[impl.name];
          expect(zodKeys(impl as never), `${impl.name} props`).toEqual(s.props);
          expect((impl as { allowedChildren?: string[] }).allowedChildren ?? null).toEqual(s.allowedChildren);
        }
        expect(Object.keys(doc.functions ?? {})).toEqual([]);
      });
      it("gives every component agent instructions and keeps extension keys valid", () => {
        for (const [name, def] of Object.entries(doc.components)) {
          expect(def.metadata?.extensions?.everpure?.instructions, name).toBeTruthy();
          for (const k of Object.keys(def.metadata?.extensions ?? {})) expect(k.startsWith("a2ui_")).toBe(false);
        }
      });
    });
  }
  it("minor versions only add", () => {
    const by = (n: string, v: string) => componentShape(CATALOG_SOURCES.find((s) => s.name === n && s.version === v)!.doc);
    for (const [older, newer] of [["1.0", "1.1"], ["1.1", "1.2"]]) {
      const a = by("sales", older), b = by("sales", newer);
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
