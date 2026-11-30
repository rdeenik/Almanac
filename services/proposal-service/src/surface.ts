// The customer-facing proposal page on catalog sales/v2. Built from the customer view of the quote only: list and
// net, never partner price, discount or margin.
import { CATALOG_IDS, DEMO_OPPORTUNITIES, WORKLOADS, type A2uiServerMessage, type A2uiComponent } from "@purplestar/contracts";
import type { CustomerQuote } from "./clients.js";

export const surfaceId = (quoteId: string) => `proposal-${quoteId}`;
const usd = (n: number | undefined) => (n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function proposalMessages(q: CustomerQuote, tco: unknown[]): A2uiServerMessage[] {
  const sid = surfaceId(q.id);
  const account = DEMO_OPPORTUNITIES.find((o) => o.id === q.opportunityId)?.account ?? q.opportunityId;
  const components: A2uiComponent[] = [
    { id: "root", component: "Column", children: ["heading", "intro", "product", "grid", "next"] },
    { id: "heading", component: "Text", text: `# Proposal for ${account}` },
    { id: "intro", component: "Text", text: `**${q.name}**. Quote ${q.id}. Prices are illustrative and valid for 30 days.` },
    { id: "product", component: "ProductHeader", name: q.product.title, tag: q.product.tag, specs: { "@path": "/specs" } },
    { id: "grid", component: "Grid", columns: "1fr 1fr", gap: "md", children: ["terms", "price"] },
    { id: "terms", component: "Panel", title: "What you get", children: ["termGrid"] },
    { id: "termGrid", component: "StatGrid", columns: 1, items: { "@path": "/terms" } },
    { id: "price", component: "PriceSummary", title: "Your price", lines: { "@path": "/lines" }, total: { "@path": "/total" }, note: "Billed monthly over the term. Illustrative pricing." },
    { id: "next", component: "Text", variant: "caption", text: "Questions? Reply to the person who sent you this proposal." },
  ];
  const data = {
    specs: [{ label: "Usable Capacity", value: `${q.capacityTb.toLocaleString("en-US")} TB` }, { label: "Rack Units", value: String(q.product.rackUnits) }],
    terms: [
      { label: "Term", value: `${q.termMonths} months` },
      { label: "Workload", value: WORKLOADS.find((w) => w.value === q.workload)?.label ?? q.workload },
      { label: "Net per month", value: usd(q.price.netMonthly) },
    ],
    lines: [{ label: "List price", amount: q.price.listTotal ?? 0 }, { label: "Your price per month", amount: q.price.netMonthly ?? 0 }],
    total: q.price.netTotal ?? 0,
  };
  return [
    { version: "1.0", createSurface: { surfaceId: sid, catalogId: CATALOG_IDS.salesV2 } },
    { version: "1.0", updateComponents: { surfaceId: sid, components } },
    { version: "1.0", updateDataModel: { surfaceId: sid, path: "/", value: data } },
    // The TCO comparison as the TCO service renders it for customers (its own surface).
    ...(tco as A2uiServerMessage[]),
  ];
}
