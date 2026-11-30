import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { tokens, THEMES, base, COMPAT_V1 } from "../dist/index.js";
// @ts-expect-error plain ESM helper
import { checkThemes, ratio } from "../scripts/check-contrast.mjs";

const css = (f: string) => readFileSync(new URL(`../dist/css/${f}`, import.meta.url), "utf8");

describe("@purplestar/tokens 2.x", () => {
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

  it("scopes themes to .ps-theme-<id>, maps onto --a2ui-* and --chart-*", () => {
    const t = css("themes.css");
    for (const id of THEMES) expect(t).toContain(`.ps-theme-${id}`);
    expect(t).toContain("--a2ui-color-primary: var(--ps-theme-action-bg)");
    expect(t).toContain("--chart-series-1: var(--ps-theme-chart-series-1)");
  });

  it("compat-v1 defines every 1.x variable from the new semantic tokens", () => {
    const c = css("compat-v1.css");
    for (const name of ["--ps-color-bg", "--ps-color-accent", "--ps-space-3", "--ps-radius-md", "--ps-font-family-base", "--ps-color-bar"]) {
      expect(COMPAT_V1[name]).toBeTruthy();
      expect(c).toContain(`${name}:`);
    }
    expect(COMPAT_V1["--ps-color-bg"]).toBe("var(--ps-theme-background)");
    expect(css("helix.css")).toContain("--ps-color-accent: var(--ps-theme-action-bg)");
  });

  it("self-hosts fonts, no CDN", () => {
    const all = css("all.css");
    for (const f of ["Antonio", "Inter", "JetBrains Mono", "IBM Plex Sans Condensed"]) expect(all).toContain(`font-family: "${f}"`);
    expect(all).not.toMatch(/fonts\.googleapis|https?:\/\//);
  });
});
