import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";

describe("scaffold", () => {
  it("has the spec, CLAUDE.md and both skills", () => {
    for (const f of ["docs/SPEC.md", "CLAUDE.md", "skills/build-with-purplestar-services/SKILL.md", "skills/publish-a-purplestar-service/SKILL.md"]) {
      expect(existsSync(f)).toBe(true);
    }
    expect(readFileSync("docs/SPEC.md", "utf8")).toContain("Verified API notes");
  });
});
