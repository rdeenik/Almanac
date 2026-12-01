// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, act, cleanup } from "@testing-library/react";
afterEach(cleanup);
import { createRenderer } from "../src/index.js";
import { CATALOG_IDS } from "@purplestar/contracts";

const S = "test-surface";
const surface = (components: object[], dataModel: object = {}) => [
  { version: "1.0" as const, createSurface: { surfaceId: S, catalogId: CATALOG_IDS.core } },
  { version: "1.0" as const, updateComponents: { surfaceId: S, components: components as never } },
  { version: "1.0" as const, updateDataModel: { surfaceId: S, path: "/", value: dataModel } },
];
const sales = { "@catalogId": CATALOG_IDS.sales };

describe("createRenderer", () => {
  it("renders core and sales components with bound data", async () => {
    const r = createRenderer({ theme: "helix" });
    r.process(surface([
      { id: "root", component: "Column", children: ["title", "steps", "table", "price", "stat"] },
      { id: "title", component: "Text", text: "## Quote Q-1042" },
      { id: "steps", component: "Stepper", ...sales, steps: ["Configure", "Term", "Review"], current: 1 },
      { id: "table", component: "OptionTable", ...sales, rows: { "@path": "/rows" }, columns: [{ key: "tb", label: "Capacity", format: "tb" }, { key: "price", label: "Price", format: "currency" }], rowKey: "tb", current: { "@path": "/sel" }, selectable: true },
      { id: "price", component: "PriceSummary", ...sales, lines: { "@path": "/lines" }, emphasis: "net" },
      { id: "stat", component: "StatRow", ...sales, label: "Power", value: "4.2", unit: "kW" },
    ], { rows: [{ tb: "200", price: 1000 }, { tb: "350", price: 2000 }], sel: "350", lines: [{ key: "list", label: "List", value: 5000 }, { key: "net", label: "Net", value: 3500 }] }));
    render(<r.Surface surfaceId={S} />);
    await waitFor(() => expect(screen.getByText("Quote Q-1042")).toBeTruthy());
    expect(screen.getByText("Term").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("350 TB")).toBeTruthy();
    expect(screen.getByText("$2,000")).toBeTruthy();
    expect(screen.getByText("$3,500").closest(".ps-price-line")?.className).toContain("ps-price-em");
    expect(screen.getByText("Power")).toBeTruthy();
    expect(document.querySelector("[data-ps-theme='helix']")).toBeTruthy();
  });

  it("renders the placeholder for a component the renderer doesn't cover", async () => {
    const r = createRenderer({ theme: "classic", catalogs: [{ id: CATALOG_IDS.core }, { id: CATALOG_IDS.sales, version: "1.0" }] });
    r.process(surface([
      { id: "root", component: "Column", children: ["stat", "future", "ok"] },
      { id: "stat", component: "StatRow", ...sales, label: "Power", value: "4.2" },
      { id: "future", component: "Hologram", "@catalogId": "https://example.test/a2ui/catalogs/sales/v2/catalog.json" },
      { id: "ok", component: "Text", text: "still here" },
    ]));
    render(<r.Surface surfaceId={S} />);
    await waitFor(() => expect(screen.getByText("still here")).toBeTruthy());
    expect(screen.getAllByText("Needs a newer catalog")).toHaveLength(2);
    expect(document.querySelector("[data-original-type='StatRow']")).toBeTruthy();
    expect(document.querySelector("[data-original-type='Hologram']")).toBeTruthy();
  });

  it("maps catalog aliases to canonical IDs", async () => {
    const alias = "https://almanac.purplestar.example/a2ui/catalogs/core/v1/catalog.json";
    const r = createRenderer({ theme: "helix", catalogAliases: { [alias]: CATALOG_IDS.core } });
    r.process([
      { version: "1.0", createSurface: { surfaceId: S, catalogId: alias } },
      { version: "1.0", updateComponents: { surfaceId: S, components: [{ id: "root", component: "Text", text: "aliased" }] } },
    ]);
    render(<r.Surface surfaceId={S} />);
    await waitFor(() => expect(screen.getByText("aliased")).toBeTruthy());
  });

  it("updates the bound value, then dispatches the action with resolved context, and applies the response", async () => {
    const onAction = vi.fn(async () => [{ version: "1.0" as const, updateDataModel: { surfaceId: S, path: "/msg", value: "saved" } }]);
    const r = createRenderer({ theme: "command-center", onAction });
    r.process(surface([
      { id: "root", component: "Column", children: ["pick", "msg"] },
      { id: "pick", component: "ChoicePicker", ...sales, options: [{ label: "100 TB", value: "100" }, { label: "350 TB", value: "350" }], value: { "@path": "/cap" }, action: { event: { name: "quote.setCapacity", context: { capacityTb: { "@path": "/cap" } } } } },
      { id: "msg", component: "Text", text: { "@path": "/msg" } },
    ], { cap: ["100"], msg: "" }));
    render(<r.Surface surfaceId={S} />);
    await waitFor(() => expect(screen.getByText("350 TB")).toBeTruthy());
    await act(async () => { fireEvent.click(screen.getByText("350 TB")); });
    await waitFor(() => expect(onAction).toHaveBeenCalled());
    expect(onAction.mock.calls[0][0]).toMatchObject({ name: "quote.setCapacity", context: { capacityTb: ["350"] } });
    await waitFor(() => expect(screen.getByText("saved")).toBeTruthy());
  });

  it("renders Badge (sales/v1 1.2) and the option table's current-row tag", async () => {
    const r = createRenderer({ theme: "classic" });
    r.process(surface([
      { id: "root", component: "Column", children: ["badge", "table"] },
      { id: "badge", component: "Badge", ...sales, label: "Draft", tone: "neutral" },
      { id: "table", component: "OptionTable", ...sales, rows: [{ tb: 200 }, { tb: 350 }], columns: [{ key: "tb", label: "Capacity", format: "tb" }], rowKey: "tb", current: "350", currentLabel: "On quote" },
    ]));
    const { container } = render(<r.Surface surfaceId={S} />);
    await waitFor(() => expect(screen.getByText("Draft").className).toContain("ps-badge"));
    expect(screen.getByText("On quote").closest("tr")!.textContent).toContain("350 TB");
    expect(container.querySelectorAll(".ps-tag")).toHaveLength(1);
  });

  it("a renderer that only covers sales/v1 1.1 shows the placeholder for Badge", async () => {
    const r = createRenderer({ theme: "helix", catalogs: [{ id: CATALOG_IDS.core }, { id: CATALOG_IDS.sales, version: "1.1" }] });
    r.process(surface([
      { id: "root", component: "Column", children: ["badge", "stat"] },
      { id: "badge", component: "Badge", ...sales, label: "Draft" },
      { id: "stat", component: "StatRow", ...sales, label: "Power", value: "4.2", unit: "kW" },
    ]));
    const { container } = render(<r.Surface surfaceId={S} />);
    await waitFor(() => expect(screen.getByText("Power")).toBeTruthy());
    expect(container.querySelector(".ps-unknown")!.textContent).toContain("Badge");
    expect(container.querySelector(".ps-badge")).toBeNull();
  });

  it("multi-select chips show a check mark when selected", async () => {
    const r = createRenderer({ theme: "helix" });
    r.process(surface([{ id: "root", component: "ChoicePicker", ...sales, multiple: true, options: [{ label: "200 TB", value: "200" }, { label: "350 TB", value: "350" }], value: { "@path": "/o" } }], { o: ["350"] }));
    const { container } = render(<r.Surface surfaceId={S} />);
    await waitFor(() => expect(screen.getByText("350 TB")).toBeTruthy());
    expect(container.querySelectorAll(".ps-chip-check")).toHaveLength(1);
    expect(container.querySelector(".ps-chip-on")!.textContent).toContain("350 TB");
  });
});
