// @vitest-environment happy-dom
// sales/v2 and core/v1 1.1 rendering. happy-dom (not jsdom) because the A2UI basic components are Lit custom
// elements; containers are attached to document.body, otherwise Lit children never render.
import { describe, it, expect, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { CATALOG_IDS } from "@purplestar/contracts";
import { createRenderer, THEMES } from "../src/index.js";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const PLATFORM = CATALOG_IDS.core.replace(/\/a2ui\/catalogs\/.*$/, "");
type Msg = Record<string, any>;
const examples = (svc: string): { title: string; messages: Msg[] }[] =>
  JSON.parse(readFileSync(resolve(process.cwd(), `packages/catalogs/examples/${svc}/examples.json`), "utf8").replaceAll("{{PLATFORM_URL}}", PLATFORM));

const mounted: (() => Promise<void>)[] = [];
afterEach(async () => { for (const u of mounted.splice(0)) await u(); });

async function mount(messages: Msg[], theme: string, onAction?: (a: { name: string }) => void) {
  const r = createRenderer({ theme, onAction: onAction as never });
  r.process(messages as never);
  const ids = [...new Set(messages.map((m) => m.createSurface?.surfaceId).filter(Boolean))] as string[];
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  await act(async () => root.render(createElement("div", null, ids.map((id) => createElement(r.Surface, { key: id, surfaceId: id })))));
  mounted.push(async () => { await act(async () => root.unmount()); el.remove(); });
  return { r, el };
}

describe("sales/v2 examples", () => {
  for (const svc of ["quote", "quote-agent", "tco", "proposal"]) {
    it(`every ${svc} example renders in every theme without the unknown-component fallback`, async () => {
      for (const set of examples(svc)) {
        for (const theme of THEMES) {
          const { el } = await mount(set.messages, theme);
          const where = `${svc} "${set.title}" (${theme})`;
          expect(el.querySelector(".ps-unknown"), where).toBeNull();
          const wrap = el.querySelector(`.ps-a2ui.ps-theme-${theme}`);
          expect(wrap, where).toBeTruthy();
          expect((wrap!.textContent ?? "").trim().length > 0 || !!wrap!.querySelector("img,input,svg,button,a2ui-image,a2ui-button"), `${where} rendered nothing`).toBe(true);
        }
        for (const u of mounted.splice(0)) await u();
      }
    });
  }

  it("clicking the quote ActionBar's Next hands the named action to onAction", async () => {
    const set = examples("quote").find((s) => s.title === "ActionBar")!;
    const seen: string[] = [];
    const { el } = await mount(set.messages, "helix", (a) => { seen.push(a.name); });
    const next = [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Next");
    expect(next).toBeTruthy();
    await act(async () => { next!.click(); });
    expect(seen).toContain("quote.nextStep");
  });
});

describe("sales/v2 inputs keep @checks messages", () => {
  const S = "checks";
  const msgs = (ok: boolean): Msg[] => [
    { version: "1.0", createSurface: { surfaceId: S, catalogId: CATALOG_IDS.salesV2 } },
    { version: "1.0", updateComponents: { surfaceId: S, components: [
      { id: "root", component: "Column", children: ["terms", "cap"] },
      { id: "terms", component: "CheckBox", label: "Accept terms", value: { "@path": "/accepted" }, "@checks": [{ condition: { "@path": "/accepted" }, message: "Accept the terms to continue." }] },
      { id: "cap", component: "Slider", label: "Capacity", min: 0, max: 100, value: { "@path": "/cap" }, "@checks": [{ condition: { "@path": "/capOk" }, message: "Pick at least 50 TB." }] },
    ] } },
    { version: "1.0", updateDataModel: { surfaceId: S, path: "/", value: { accepted: ok, cap: 10, capOk: ok } } },
  ];
  const errors = (el: Element) => [...el.querySelectorAll(".ps2-check-errors")].map((e) => e.textContent);

  it("shows failing messages, links them to the input, and clears them when valid", async () => {
    const { r, el } = await mount(msgs(false), "helix");
    expect(errors(el)).toEqual(["Accept the terms to continue.", "Pick at least 50 TB."]);
    for (const sel of ['input[type="checkbox"]', 'input[type="range"]']) {
      const input = el.querySelector(sel)!;
      expect(input.getAttribute("aria-invalid"), sel).toBe("true");
      expect(el.querySelector(`[id="${input.getAttribute("aria-describedby")}"]`)?.getAttribute("role")).toBe("alert");
    }
    await act(async () => r.process([
      { version: "1.0", updateDataModel: { surfaceId: S, path: "/accepted", value: true } },
      { version: "1.0", updateDataModel: { surfaceId: S, path: "/capOk", value: true } },
    ] as never));
    expect(errors(el)).toEqual([]);
  });
});

describe("core/v1 1.1 and Markdown", () => {
  it("renders the added basic components from core/v1 1.1 and keeps 1.0 payloads working", async () => {
    const { el } = await mount([
      { version: "1.0", createSurface: { surfaceId: "c", catalogId: CATALOG_IDS.core } },
      { version: "1.0", updateComponents: { surfaceId: "c", components: [
        { id: "root", component: "Column", children: ["t", "tabs"] },
        { id: "t", component: "Text", text: "Hello" },
        { id: "tabs", component: "Tabs", tabs: [{ title: "One", child: "a" }, { title: "Two", child: "b" }] },
        { id: "a", component: "Text", text: "First tab" },
        { id: "b", component: "Text", text: "Second tab" },
      ] } },
    ], "classic");
    expect(el.querySelector(".ps-unknown")).toBeNull();
    expect(el.textContent).toContain("Hello");
  });

  it("renders Markdown in sales/v2 Text instead of showing it raw", async () => {
    const { el } = await mount([
      { version: "1.0", createSurface: { surfaceId: "m", catalogId: CATALOG_IDS.salesV2 } },
      { version: "1.0", updateComponents: { surfaceId: "m", components: [{ id: "root", component: "Text", text: "**Bold** move" }] } },
    ], "helix");
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const html = el.innerHTML + [...el.querySelectorAll("*")].map((n) => (n as Element & { shadowRoot?: ShadowRoot }).shadowRoot?.innerHTML ?? "").join("");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).not.toContain("**Bold**");
  });
});
