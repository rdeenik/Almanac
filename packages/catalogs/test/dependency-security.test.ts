// Dependency security (GHSA-mrhx-c7xc-m3w5): every zod 3 import is served by lib/zod3-compat, which re-exports
// zod 4.6.7's legacy v3 entry with the collection-bounds patch (patches/zod4+4.6.7.patch). Oversized constrained
// collections must be rejected before any element is parsed, in every entry point and both module formats.
import { createRequire } from "node:module";
import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as root from "zod";
import * as v3 from "zod/v3";
import * as v4 from "zod/v4";

const require = createRequire(import.meta.url);

// Exercise every public runtime entry point in the patched Zod 3 package,
// including its bundled preview of Zod 4, in both module formats.
const entrypoints = [
  ["root ESM", root.z, false],
  ["v3 ESM", v3.z, false],
  ["v4 ESM", v4.z, true],
  ["root CJS", require("zod").z, false],
  ["v3 CJS", require("zod/v3").z, false],
  ["v4 CJS", require("zod/v4").z, true],
] as const;

for (const [name, z, isV4] of entrypoints) {
  for (const async of [false, true]) {
    test(`${name}: oversized collections skip element validation (${async ? "async" : "sync"})`, async () => {
      let visited = 0;
      let refined = 0;
      const element = z.preprocess((value: unknown) => {
        visited++;
        return value;
      }, z.string());
      const large = Array(100_000).fill(42);
      const cases = [
        [z.array(element).max(2, "too many"), large],
        [z.array(element).length(2, "too many"), large],
        [z.set(element).max(2, "too many"), new Set([1, 2, 3])],
        [z.set(element).size(2, "too many"), new Set([1, 2, 3])],
        ...(isV4 ? [[z.map(element, element).check(z.maxSize(2, { error: "too many" })), new Map([[1, 1], [2, 2], [3, 3]])]] : []),
      ];
      for (const [collection, input] of cases) {
        const schema = z.object({
          items: collection.refine(() => { refined++; return true; }).pipe(
            z.any().transform((value: unknown) => { refined++; return value; }),
          ),
        });
        const result = async
          ? await schema.safeParseAsync({ items: input })
          : schema.safeParse({ items: input });
        expect(result.success).toBe(false);
        expect(result.error.issues.length).toBe(1);
        expect(result.error.issues[0].code).toBe("too_big");
        expect(result.error.issues[0].message).toBe("too many");
        expect(result.error.issues[0].path).toEqual(["items"]);
      }
      expect(visited).toBe(0);
      expect(refined).toBe(0);
    });
  }

  test(`${name}: valid inputs, defaults, transforms and ordinary errors are unchanged`, async () => {
    const schema = z.object({
      items: z.array(z.string().transform((s: string) => s.toUpperCase())).max(2),
      label: z.string().default("default"),
    });
    expect(schema.parse({ items: ["ok"] })).toEqual({ items: ["OK"], label: "default" });
    expect(await schema.parseAsync({ items: ["ok"] })).toEqual({ items: ["OK"], label: "default" });
    expect(schema.safeParse({ items: [42] }).error.issues[0].code).toBe("invalid_type");
    expect(z.array(z.string()).length(2).safeParse(["one"]).error.issues[0].code).toBe("too_small");
    expect(z.array(z.string()).max(2).safeParse("wrong type").error.issues[0].code).toBe("invalid_type");
    expect([...z.set(z.string()).max(2).parse(new Set(["ok"]))]).toEqual(["ok"]);
    if (isV4) {
      // A bound after an overwrite must see the rewritten value, not the input.
      expect(z.array(z.number()).overwrite((a: number[]) => a.slice(0, 2)).max(2).parse([1, 2, 3])).toEqual([1, 2]);
    }
  });
}

test("the vulnerable zod 3.25.76 release is not installed", () => {
  const lock = readFileSync(resolve(process.cwd(), "package-lock.json"), "utf8");
  expect(lock).not.toContain("zod-3.25.76");
  expect(JSON.parse(readFileSync(resolve(process.cwd(), "node_modules/zod/package.json"), "utf8")).description).toContain("zod 4.6.7");
});
