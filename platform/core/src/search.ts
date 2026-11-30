// One search across every interface: surfaces, actions, OpenAPI operations, MCP tools and A2A skills.
import { parseCatalogId } from "@purplestar/contracts";
import type { ServiceStore, InterfaceRow } from "./service-store.js";
import type { Registry } from "./registry.js";
import type { Manifest } from "./resolve.js";

export interface Capability { kind: "service" | "surface" | "action" | "operation" | "tool" | "skill"; interface: "a2ui" | "api" | "mcp" | "a2a" | null; name: string; summary: string }
export interface ServiceSummary {
  id: string; name: string; description: string; version: string; status: string; owner: string;
  personas: string[]; interfaces: { type: string; level: string; ok: boolean }[];
  catalogs: { id: string; minVersion: string }[];
  health: { ok: boolean; checkedAt: string; latencyMs: number | null } | null;
  matches?: Capability[];
}

export function capabilitiesOf(m: Manifest, ifaces: InterfaceRow[]): Capability[] {
  const out: Capability[] = [{ kind: "service", interface: null, name: m.id, summary: `${m.name}. ${m.description}` }];
  const a = m.interfaces.a2ui;
  if (a) {
    for (const s of a.surfaces) out.push({ kind: "surface", interface: "a2ui", name: s.id, summary: s.summary });
    for (const [name, scope] of Object.entries(a.actions)) out.push({ kind: "action", interface: "a2ui", name, summary: `Action, needs ${scope}` });
  }
  for (const i of ifaces) {
    const d = i.descriptor ? JSON.parse(i.descriptor) : {};
    if (i.type === "api") for (const op of d.operations ?? []) out.push({ kind: "operation", interface: "api", name: `${op.method} ${op.path}${op.operationId ? ` (${op.operationId})` : ""}`, summary: [op.summary, op.description].filter(Boolean).join(". ") });
    if (i.type === "mcp") for (const t of d.tools ?? []) out.push({ kind: "tool", interface: "mcp", name: t.name, summary: t.description ?? "MCP tool" });
    if (i.type === "a2a") for (const s of d.skills ?? []) out.push({ kind: "skill", interface: "a2a", name: s.name || s.id, summary: s.description ?? "A2A skill" });
  }
  return out;
}

const words = (q: string) => q.toLowerCase().split(/[^a-z0-9:.]+/).filter((w) => w.length > 1);
function matches(c: Capability, serviceText: string, terms: string[]) {
  const text = `${c.name} ${c.summary}`.toLowerCase();
  return terms.every((t) => text.includes(t) || serviceText.includes(t)) && terms.some((t) => text.includes(t));
}

export async function listServices(registry: Registry, store: ServiceStore, f: { q?: string; persona?: string; interface?: string; catalog?: string } = {}): Promise<ServiceSummary[]> {
  const latest = await store.allLatestActive();
  const allIfaces = await store.allInterfaces();
  const out: ServiceSummary[] = [];
  for (const row of latest) {
    const m = JSON.parse(row.manifest) as Manifest;
    const ifaces = allIfaces.filter((i) => i.service_id === row.service_id && i.version === row.version);
    if (f.persona && !m.personas.includes(f.persona)) continue;
    if (f.interface && !(f.interface in m.interfaces)) continue;
    const catalogs = m.interfaces.a2ui?.catalogs ?? [];
    if (f.catalog) {
      const want = f.catalog.toLowerCase();
      if (!catalogs.some((c) => { const p = parseCatalogId(c.id); return c.id === f.catalog || (p && (`${p.name}/v${p.major}` === want || p.name === want)); })) continue;
    }
    let hits: Capability[] | undefined;
    if (f.q?.trim()) {
      const terms = words(f.q);
      const serviceText = `${m.id} ${m.name} ${m.description}`.toLowerCase();
      hits = capabilitiesOf(m, ifaces).filter((c) => matches(c, serviceText, terms));
      if (!hits.length) continue;
    }
    const svc = await registry.getService(row.service_id);
    const h = await store.latestHealth(row.service_id);
    out.push({
      id: m.id, name: m.name, description: m.description, version: m.version, status: row.status, owner: svc?.owner_team ?? "",
      personas: m.personas, interfaces: ifaces.map((i) => ({ type: i.type, level: i.level, ok: !!i.ok })), catalogs,
      health: h ? { ok: !!h.ok, checkedAt: h.checked_at, latencyMs: h.latency_ms } : null,
      ...(hits ? { matches: hits.slice(0, 20) } : {}),
    });
  }
  return out;
}
