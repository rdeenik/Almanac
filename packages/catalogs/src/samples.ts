import { CATALOG_IDS } from "@purplestar/contracts";

/** Illustrative sample usage for every catalog component (gallery and docs). */
export interface ComponentSample {
  catalog: "core" | "sales";
  component: string;
  since: string;
  components: Record<string, unknown>[];
  dataModel?: Record<string, unknown>;
}

const S = { "@catalogId": CATALOG_IDS.sales };
const txt = (id: string, text: string) => ({ id, component: "Text", text });

export const COMPONENT_SAMPLES: ComponentSample[] = [
  { catalog: "core", component: "Text", since: "1.0", components: [{ id: "root", component: "Column", children: ["h", "b", "c"] }, txt("h", "## Heading"), txt("b", "Body text with **bold**."), { id: "c", component: "Text", text: "Caption text", variant: "caption" }] },
  { catalog: "core", component: "Row", since: "1.0", components: [{ id: "root", component: "Row", children: ["a", "b", "c"], justify: "spaceBetween" }, txt("a", "Left"), txt("b", "Middle"), txt("c", "Right")] },
  { catalog: "core", component: "Column", since: "1.0", components: [{ id: "root", component: "Column", children: ["a", "b"] }, txt("a", "First"), txt("b", "Second")] },
  { catalog: "core", component: "List", since: "1.0", components: [{ id: "root", component: "List", children: { componentId: "item", path: "/items" } }, { id: "item", component: "Text", text: { "@path": "name" } }], dataModel: { items: [{ name: "Northwind Health" }, { name: "Contoso Retail" }] } },
  { catalog: "core", component: "Card", since: "1.0", components: [{ id: "root", component: "Card", child: "col" }, { id: "col", component: "Column", children: ["t", "d"] }, txt("t", "### Card title"), txt("d", "Cards group one section.")] },
  { catalog: "core", component: "Divider", since: "1.0", components: [{ id: "root", component: "Column", children: ["a", "d", "b"] }, txt("a", "Above"), { id: "d", component: "Divider" }, txt("b", "Below")] },
  { catalog: "core", component: "Button", since: "1.0", components: [{ id: "root", component: "Row", children: ["p", "d", "l"] }, { id: "p", component: "Button", variant: "primary", child: "pt", action: { event: { name: "demo.primary" } } }, txt("pt", "Submit for approval"), { id: "d", component: "Button", child: "dt", action: { event: { name: "demo.default" } } }, txt("dt", "Back"), { id: "l", component: "Button", variant: "borderless", child: "lt", action: { event: { name: "demo.link" } } }, txt("lt", "Compare terms")] },
  { catalog: "core", component: "TextField", since: "1.0", components: [{ id: "root", component: "TextField", label: "Customer reference", value: { "@path": "/ref" }, placeholder: "PO number" }], dataModel: { ref: "" } },
  { catalog: "core", component: "CheckBox", since: "1.0", components: [{ id: "root", component: "CheckBox", label: "Include support", value: { "@path": "/support" } }], dataModel: { support: true } },
  { catalog: "sales", component: "Stepper", since: "1.0", components: [{ id: "root", component: "Stepper", ...S, steps: ["Configure", "Term and options", "Review and submit"], current: 1 }] },
  { catalog: "sales", component: "ChoicePicker", since: "1.0", components: [{ id: "root", component: "ChoicePicker", ...S, label: "Capacity", options: [100, 200, 350, 500].map((v) => ({ label: `${v} TB`, value: String(v) })), value: { "@path": "/cap" } }], dataModel: { cap: ["350"] } },
  {
    catalog: "sales", component: "OptionTable", since: "1.0",
    components: [{ id: "root", component: "OptionTable", ...S, rows: { "@path": "/rows" }, rowKey: "capacityTb", current: { "@path": "/sel" }, currentLabel: "On quote", selectable: true, columns: [{ key: "capacityTb", label: "Capacity", format: "tb", align: "start" }, { key: "monthly", label: "Per month", format: "currency" }, { key: "total", label: "Total", format: "currency" }] }],
    dataModel: { sel: "350", rows: [{ capacityTb: 200, termMonths: 36, monthly: 1960, total: 70560 }, { capacityTb: 350, termMonths: 36, monthly: 3430, total: 123480 }, { capacityTb: 500, termMonths: 36, monthly: 4410, total: 158760 }] },
  },
  { catalog: "sales", component: "PriceSummary", since: "1.0", components: [{ id: "root", component: "PriceSummary", ...S, lines: { "@path": "/lines" }, emphasis: "net", note: "Illustrative pricing." }], dataModel: { lines: [{ key: "list", label: "List price", value: 176400, format: "currency" }, { key: "net", label: "Net price", value: 123480, format: "currency" }] } },
  { catalog: "sales", component: "Badge", since: "1.2", components: [{ id: "root", component: "Row", children: ["n", "i", "s", "w"] }, { id: "n", component: "Badge", ...S, label: "Draft" }, { id: "i", component: "Badge", ...S, label: "Submitted for approval", tone: "info" }, { id: "s", component: "Badge", ...S, label: "Approved", tone: "success" }, { id: "w", component: "Badge", ...S, label: "Needs review", tone: "warning" }] },
  { catalog: "sales", component: "StatRow", since: "1.1", components: [{ id: "root", component: "Column", children: ["p", "r"] }, { id: "p", component: "StatRow", ...S, label: "Estimated power", value: "3.2", unit: "kW" }, { id: "r", component: "StatRow", ...S, label: "Rack space", value: "6", unit: "RU" }] },
];

/** Turn a sample into A2UI v1.0 messages for a surface. */
export function sampleMessages(sample: ComponentSample, surfaceId: string) {
  return [
    { version: "1.0" as const, createSurface: { surfaceId, catalogId: CATALOG_IDS.core } },
    { version: "1.0" as const, updateComponents: { surfaceId, components: sample.components as never } },
    ...(sample.dataModel ? [{ version: "1.0" as const, updateDataModel: { surfaceId, path: "/", value: sample.dataModel } }] : []),
  ];
}
