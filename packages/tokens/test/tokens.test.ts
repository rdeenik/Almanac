import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { tokens, THEMES, base, COMPAT_V1 } from "../dist/index.js";
// @ts-expect-error plain ESM helper
import { checkThemes, ratio } from "../scripts/check-contrast.mjs";

const css = (f: string) => readFileSync(new URL(`../dist/css/${f}`, import.meta.url), "utf8");

describe("@everpure/tokens 2.x", () => {
  it("has four themes with an identical semantic token set", () => {
    expect(THEMES).toEqual(["helix", "command-center", "pure1", "proposal"]);
    const names = (t: string) => tokens[t as keyof typeof tokens].map((x) => x.name).sort().join();
    for (const t of THEMES) expect(names(t)).toBe(names("helix"));
    expect(base.length).toBeGreaterThan(40);
  });

  it("every theme passes the contrast gate, and the gate catches a regression", () => {
    const built = THEMES.map((id) => ({ id, tokens: tokens[id] }));
    expect(checkThemes(built)).toEqual([]);
    const broken = built.map((th) => th.id !== "helix" ? th : { ...th, tokens: th.tokens.map((t) => t.name === "theme.text-muted" ? { ...t, value: "#d0d0d0" } : t) });
    expect(checkThemes(broken).some((f: string) => f.startsWith("helix: text-muted"))).toBe(true);
    expect(ratio("#000000", "#ffffff")).toBeCloseTo(21);
  });

  it("scopes themes to .ep-theme-<id>, maps onto --a2ui-* and --chart-*", () => {
    const t = css("themes.css");
    for (const id of THEMES) expect(t).toContain(`.ep-theme-${id}`);
    expect(t).toContain("--a2ui-color-primary: var(--ep-theme-action-bg)");
    expect(t).toContain("--chart-series-1: var(--ep-theme-chart-series-1)");
  });

  it("compat-v1 defines every 1.x variable from the new semantic tokens", () => {
    const c = css("compat-v1.css");
    for (const name of ["--ep-color-bg", "--ep-color-accent", "--ep-space-3", "--ep-radius-md", "--ep-font-family-base", "--ep-color-bar"]) {
      expect(COMPAT_V1[name]).toBeTruthy();
      expect(c).toContain(`${name}:`);
    }
    expect(COMPAT_V1["--ep-color-bg"]).toBe("var(--ep-theme-background)");
    expect(css("helix.css")).toContain("--ep-color-accent: var(--ep-theme-action-bg)");
  });

  it("self-hosts fonts, no CDN", () => {
    const all = css("all.css");
    for (const f of ["Antonio", "Inter", "JetBrains Mono", "IBM Plex Sans Condensed"]) expect(all).toContain(`font-family: "${f}"`);
    expect(all).not.toMatch(/fonts\.googleapis|https?:\/\//);
  });
});
