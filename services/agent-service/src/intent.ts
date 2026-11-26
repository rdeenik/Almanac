// Scripted ($0) intent parsing. The optional LLM mode (llm.ts) produces the same Intent shape.
import { CAPACITIES_TB, TERMS_MONTHS } from "@everpure/contracts";

export type Intent =
  | { kind: "size"; capacityTb: number; workload: string; termMonths: number; opportunityId?: string }
  | { kind: "compare"; capacityTb: number; workload: string; opportunityId?: string }
  | { kind: "help" };

const WORKLOAD_WORDS: [RegExp, string][] = [
  [/\b(vmware|vsphere|vsan|virtual(i[sz]ation)?)\b/i, "vmware"],
  [/\b(databases?|sql|oracle|postgres|db)\b/i, "databases"],
  [/\b(file|object|s3|nas|unstructured)\b/i, "file-object"],
  [/\b(ai|ml|gpu|training|inference)\b/i, "ai"],
];

export const snapTerm = (months: number) => TERMS_MONTHS.reduce((a, b) => (Math.abs(b - months) < Math.abs(a - months) ? b : a));
export const snapCapacity = (tb: number) => CAPACITIES_TB.reduce((a, b) => (Math.abs(b - tb) < Math.abs(a - tb) ? b : a));

export function parseIntent(text: string): Intent {
  const t = text.trim().slice(0, 500);
  const cap = /(\d+(?:[.,]\d+)?)\s*(pb|tb|tib)\b/i.exec(t);
  const years = /(\d+)\s*(?:-|\s)?(years?|yrs?|y)\b/i.exec(t);
  const months = /(\d+)\s*(?:-|\s)?(months?|mos?)\b/i.exec(t);
  const workload = WORKLOAD_WORDS.find(([re]) => re.test(t))?.[1] ?? "vmware";
  const opportunityId = /\b006-[A-Z0-9]{4}\b/i.exec(t)?.[0].toUpperCase();
  const capacityTb = cap ? Math.round(Number(cap[1].replace(",", ".")) * (cap[2].toLowerCase() === "pb" ? 1000 : 1)) : undefined;
  const termMonths = years ? snapTerm(Number(years[1]) * 12) : months ? snapTerm(Number(months[1])) : 36;
  if (/compare\s+terms?/i.test(t) && capacityTb) return { kind: "compare", capacityTb, workload, opportunityId };
  if (capacityTb && capacityTb > 0) return { kind: "size", capacityTb, workload, termMonths, opportunityId };
  return { kind: "help" };
}

/** Three standard capacity points around the request, e.g. 350 -> 200, 350, 500. */
export function nearbyPoints(tb: number): number[] {
  const i = CAPACITIES_TB.indexOf(snapCapacity(tb) as never);
  const start = Math.max(0, Math.min(CAPACITIES_TB.length - 3, i - 1));
  return CAPACITIES_TB.slice(start, start + 3) as unknown as number[];
}
