// Optional LLM mode (AGENT_MODE=llm + ANTHROPIC_API_KEY secret). Off by default.
// The model only extracts intent; rendering stays deterministic, so output is limited to the sales
// components plus text and buttons. Its JSON is validated with zod before use.
// Uses the Messages API over fetch (no SDK dependency in this Worker); switch to @anthropic-ai/sdk if preferred.
import { z } from "zod";
import { WORKLOADS } from "@purplestar/contracts";
import { snapCapacity, snapTerm, type LlmIntent as Intent } from "./intent.js";

const LlmIntent = z.object({
  kind: z.enum(["size", "compare", "help"]),
  capacityTb: z.number().positive().max(100_000).nullable(),
  workload: z.enum(WORKLOADS.map((w) => w.value) as [string, ...string[]]).nullable(),
  termMonths: z.number().int().positive().max(120).nullable(),
});

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "capacityTb", "workload", "termMonths"],
  properties: {
    kind: { type: "string", enum: ["size", "compare", "help"], description: "size: the user wants capacity sized or priced. compare: compare terms for a capacity. help: anything else." },
    capacityTb: { type: ["number", "null"], description: "Capacity in TB (convert PB to TB). null if not stated." },
    workload: { type: ["string", "null"], enum: [...WORKLOADS.map((w) => w.value), null] },
    termMonths: { type: ["integer", "null"], description: "Term in months (years x 12). null if not stated." },
  },
};

export async function llmIntent(text: string, apiKey: string, model = "claude-opus-5-5"): Promise<Intent | null> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01" },
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: "You extract storage sizing intent from a sales chat message. Return only the requested JSON.",
      messages: [{ role: "user", content: text.slice(0, 2000) }],
    }),
  });
  if (!res.ok) return null;
  const r = (await res.json()) as { stop_reason: string; content: { type: string; text?: string }[] };
  if (r.stop_reason === "refusal") return null;
  const block = r.content.find((b) => b.type === "text");
  if (!block?.text) return null;
  let raw: unknown;
  try { raw = JSON.parse(block.text); } catch { return null; }
  const parsed = LlmIntent.safeParse(raw);
  if (!parsed.success) return null;
  const p = parsed.data;
  if (p.kind === "help" || !p.capacityTb) return { kind: "help" };
  const workload = p.workload ?? "vmware";
  if (p.kind === "compare") return { kind: "compare", capacityTb: snapCapacity(p.capacityTb), workload };
  return { kind: "size", capacityTb: p.capacityTb, workload, termMonths: snapTerm(p.termMonths ?? 36) };
}
