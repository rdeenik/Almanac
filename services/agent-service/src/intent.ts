// Scripted ($0) intent parsing: regex and keywords, no model. It only PREFILLS the shared quote configuration (/cfg);
// the opportunity is always asked unless the text names one. The optional LLM mode (llm.ts) returns an LlmIntent,
// mapped onto the same prefill.
import { CAPACITY_MAX_TB, CAPACITY_MIN_TB, CAPACITY_STEP_TB, CAPACITIES_TB, DEMO_OPPORTUNITIES, TERMS_MONTHS, type DemoOpportunity } from "@purplestar/contracts";

/** What the LLM mode returns (kept from 2.0). */
export type LlmIntent =
  | { kind: "size"; capacityTb: number; workload: string; termMonths: number }
  | { kind: "compare"; capacityTb: number; workload: string }
  | { kind: "help" };

export type Intent =
  | { kind: "flow"; cfg: Record<string, unknown> }
  | { kind: "compare"; capacityTb: number; workload: string }
  | { kind: "help" };

export const snapTerm = (months: number) => TERMS_MONTHS.reduce((a, b) => (Math.abs(b - months) < Math.abs(a - months) ? b : a));
export const snapCapacity = (tb: number) => CAPACITIES_TB.reduce((a, b) => (Math.abs(b - tb) < Math.abs(a - tb) ? b : a));
/** Any capacity onto the slider: a multiple of 25 TB within 100 to 4200. */
export const sliderCapacity = (tb: number) => Math.min(CAPACITY_MAX_TB, Math.max(CAPACITY_MIN_TB, Math.round(tb / CAPACITY_STEP_TB) * CAPACITY_STEP_TB));

const WORKLOAD_WORDS: [RegExp, string][] = [
  [/\b(vmware|vsphere|vsan|virtual(i[sz]ation)?)\b/i, "vmware"],
  [/\b(databases?|sql|oracle|postgres|db)\b/i, "databases"],
  [/\b(file|object|s3|nas|unstructured)\b/i, "file-object"],
  [/\b(ai|ml|gpu|training|inference)\b/i, "ai"],
];

/** Pull what the text states into /cfg values (the components' shape). Values are validated again later. */
export function prefillFrom(raw: string): Record<string, unknown> {
  const t = raw.trim().slice(0, 500);
  const cfg: Record<string, unknown> = {};
  const cap = /(\d+(?:[.,]\d+)?)\s*(pb|tb|tib)\b/i.exec(t);
  if (cap) cfg.capacity = sliderCapacity(Math.round(Number(cap[1].replace(",", ".")) * (cap[2].toLowerCase() === "pb" ? 1000 : 1)));
  const w = WORKLOAD_WORDS.find(([re]) => re.test(t))?.[1];
  if (w) cfg.workload = [w];
  const years = /(\d+)\s*(?:-|\s)?(years?|yrs?|y)\b/i.exec(t);
  const months = /(\d+)\s*(?:-|\s)?(months?|mos?)\b/i.exec(t);
  const m = years ? Number(years[1]) * 12 : months ? Number(months[1]) : undefined;
  if (m) cfg.term = [String(snapTerm(m))];
  if (/\bfc\b|fib(re|er) channel/i.test(t)) cfg.connectivity = ["FC"];
  else if (/\beth(ernet)?\b/i.test(t)) cfg.connectivity = ["ETH"];
  if (/\bdc (power|psu)\b/i.test(t)) cfg.dcPower = true;
  return cfg;
}

export function parseIntent(raw: string): Intent {
  const t = raw.trim().slice(0, 500);
  const cfg = prefillFrom(t);
  if (/compare\s+terms?/i.test(t)) return { kind: "compare", capacityTb: Number(cfg.capacity ?? 350), workload: String((cfg.workload as string[] | undefined)?.[0] ?? "vmware") };
  if (Object.keys(cfg).length || /\b(size|sizing|quote|need|capacity|opportunit)/i.test(t)) return { kind: "flow", cfg };
  return { kind: "help" };
}

/** The LLM's answer as the same intent. */
export function fromLlm(i: LlmIntent): Intent {
  if (i.kind === "help") return i;
  if (i.kind === "compare") return { kind: "compare", capacityTb: sliderCapacity(i.capacityTb), workload: i.workload };
  return { kind: "flow", cfg: { capacity: sliderCapacity(i.capacityTb), workload: [i.workload], term: [String(snapTerm(i.termMonths))] } };
}

/** An opportunity the text names, by id (006-XXXX) or by account ("for Contoso"). Null when none or ambiguous. */
export function matchOpportunity(raw: string, opps: readonly DemoOpportunity[] = DEMO_OPPORTUNITIES): DemoOpportunity | null {
  const t = raw.toLowerCase();
  const byId = opps.filter((o) => t.includes(o.id.toLowerCase()));
  if (byId.length === 1) return byId[0];
  const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  const byName = opps.filter((o) => t.includes(o.account.toLowerCase()) || words(o.account).some((w) => new RegExp(`\\b${w}\\b`).test(t)));
  return byName.length === 1 ? byName[0] : null;
}
