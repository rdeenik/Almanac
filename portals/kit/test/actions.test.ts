import { describe, it, expect } from "vitest";
import { safeOpenUrl } from "../src/actions.js";

describe("portal.openUrl", () => {
  it("opens absolute http(s) URLs only, in a new tab", () => {
    const opened: string[] = [];
    const open = (u: string) => opened.push(u);
    expect(safeOpenUrl("https://proposal-portal.example/proposals/Q-1042?t=1.abc", open)).toBe(true);
    expect(safeOpenUrl("http://localhost:8804/proposals/Q-1042", open)).toBe(true);
    for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,<script>1</script>", "file:///etc/passwd", "vbscript:x", "/relative/path", "//evil.example", "", null, undefined, 42, { href: "https://x" }])
      expect(safeOpenUrl(bad, open), String(bad)).toBe(false);
    expect(opened).toEqual(["https://proposal-portal.example/proposals/Q-1042?t=1.abc", "http://localhost:8804/proposals/Q-1042"]);
  });
});
