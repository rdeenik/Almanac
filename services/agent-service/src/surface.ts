// Chat reply surfaces. Built from the same catalog components as the quote flow (OptionTable is sales/v1).
import { CATALOG_IDS, WORKLOADS, type A2uiServerMessage, type A2uiComponent } from "@everpure/contracts";

const SALES = { "@catalogId": CATALOG_IDS.sales };
const text = (id: string, t: unknown, variant?: "caption") => ({ id, component: "Text", text: t, ...(variant ? { variant } : {}) });
const button = (id: string, label: string, name: string, context: Record<string, unknown>, variant: "primary" | "default" = "default"): A2uiComponent[] => [
  { id, component: "Button", variant, child: `${id}Label`, action: { event: { name, context } } },
  text(`${id}Label`, label),
];
export const workloadLabel = (w: string) => WORKLOADS.find((x) => x.value === w)?.label ?? w;

/** Labels for the price fields the quote service returns. The agent has no pricing rules; it only names columns. */
const FIELD_LABELS: Record<string, [string, string]> = {
  listMonthly: ["List / month", "currency"], listTotal: ["List total", "currency"], discountPct: ["Discount", "percent"],
  netMonthly: ["Net / month", "currency"], netTotal: ["Net total", "currency"], marginPct: ["Margin", "percent"],
  partnerMonthly: ["Partner price / month", "currency"], partnerTotal: ["Partner price total", "currency"],
};
/**
 * Chat replies use compact columns so the table fits a chat panel: the monthly and total price the caller may see,
 * plus margin when the quote service sent it (sellers only). The quote flow keeps the full table. This is a content
 * choice by the service, not styling: the columns come from the persona-filtered rows the quote service returned.
 */
const COMPACT = ["netMonthly", "netTotal", "partnerMonthly", "partnerTotal", "marginPct"];
export function columnsFor(row: Record<string, unknown>, first: "capacityTb" | "termMonths") {
  const lead = first === "capacityTb" ? { key: "capacityTb", label: "Capacity", format: "tb", align: "start" } : { key: "termMonths", label: "Term", format: "months", align: "start" };
  return [lead, ...COMPACT.filter((k) => k in row).map((k) => ({ key: k, label: FIELD_LABELS[k][0], format: FIELD_LABELS[k][1] }))];
}

export interface OptionsReply {
  surfaceId: string;
  message: string;
  rows: Record<string, unknown>[];
  mode: "capacity" | "term";
  selectedCapacity: number;
  termMonths: number;
  workload: string;
  opportunityId?: string;
}

export function optionsSurface(r: OptionsReply, create: boolean): A2uiServerMessage[] {
  const rowKey = r.mode === "capacity" ? "capacityTb" : "termMonths";
  const ctx = { capacityTb: { "@path": "/selectedCapacity" }, termMonths: { "@path": "/termMonths" }, workload: r.workload, ...(r.opportunityId ? { opportunityId: r.opportunityId } : {}) };
  const components: A2uiComponent[] = [
    { id: "root", component: "Column", children: ["reply", "options", "note", "actions"] },
    text("reply", { "@path": "/message" }),
    {
      id: "options", component: "OptionTable", ...SALES, rows: { "@path": "/rows" }, columns: columnsFor(r.rows[0] ?? {}, rowKey), rowKey,
      current: { "@path": r.mode === "capacity" ? "/selectedCapacity" : "/termMonths" }, selectable: true,
    },
    text("note", "Illustrative pricing from the quote service. Pick a row, then create the quote.", "caption"),
    { id: "actions", component: "Row", children: ["createQuote", ...(r.mode === "capacity" ? ["compareTerms"] : [])] },
    ...button("createQuote", "Create quote", "agent.createQuote", ctx, "primary"),
    ...(r.mode === "capacity" ? button("compareTerms", "Compare terms", "agent.compareTerms", ctx) : []),
  ];
  const data = { message: r.message, rows: r.rows, selectedCapacity: String(r.selectedCapacity), termMonths: String(r.termMonths) };
  return [
    ...(create ? [{ version: "1.0" as const, createSurface: { surfaceId: r.surfaceId, catalogId: CATALOG_IDS.core } }] : []),
    { version: "1.0", updateComponents: { surfaceId: r.surfaceId, components } },
    { version: "1.0", updateDataModel: { surfaceId: r.surfaceId, path: "/", value: data } },
  ];
}

export function textSurface(surfaceId: string, message: string, create = true, extra: A2uiComponent[] = [], extraIds: string[] = []): A2uiServerMessage[] {
  return [
    ...(create ? [{ version: "1.0" as const, createSurface: { surfaceId, catalogId: CATALOG_IDS.core } }] : []),
    { version: "1.0", updateComponents: { surfaceId, components: [{ id: "root", component: "Column", children: ["reply", ...extraIds] }, text("reply", message), ...extra] } },
  ];
}

/** The confirmation is a new message (new surface), so the option table it came from stays in the conversation. */
export function createdSurface(surfaceId: string, quoteId: string, capacityTb: number, termMonths: number): A2uiServerMessage[] {
  return textSurface(surfaceId, `Created quote **${quoteId}** for ${capacityTb} TB on a ${termMonths}-month term.`, true,
    [{ id: "openRow", component: "Row", children: ["openQuote"] },
     // An outcome the portal handles: services never navigate.
     ...button("openQuote", "Open quote", "portal.openQuote", { quoteId, step: 2 }, "primary")],
    ["openRow"]);
}

export const HELP = "I can size storage and draft quotes. Try: \"Size 350 TB for VMware, 3 years\", \"Size 1 PB for AI, 60 months\" or \"Compare terms for 500 TB\". Workloads: VMware, databases, file and object, AI.";
