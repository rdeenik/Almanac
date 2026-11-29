import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApi, ago } from "../api.js";
import { PageHeader, Loading, ErrorNote, INTERFACE_STYLE } from "../ui.js";

export interface Health { ok: boolean; checkedAt: string; latencyMs: number | null; error?: string | null }
interface Summary {
  id: string; name: string; description: string; version: string; status: string; owner: string; personas: string[];
  interfaces: { type: string; level: string; ok: boolean }[];
  catalogs: { id: string; minVersion: string }[];
  health: Health | null;
  matches?: { kind: string; interface: string | null; name: string; summary: string }[];
}

export function HealthBadge({ h }: { h: Health | null }) {
  if (!h) return <span className="badge">health unknown</span>;
  return (
    <span className={`badge ${h.ok ? "badge-ok" : "badge-bad"}`} title={`checked ${ago(h.checkedAt)}${h.error ? `: ${h.error}` : ""}`}>
      <span className={`dot ${h.ok ? "animate-pulse" : ""}`} />{h.ok ? "healthy" : "unhealthy"}{h.latencyMs != null ? ` · ${h.latencyMs} ms` : ""}
    </span>
  );
}
export const LEVEL: Record<string, string> = { validated: "Validated", documented: "Documented", listed: "Listed" };

export function InterfaceChip({ type, level }: { type: string; level?: string }) {
  return <span className={`badge ${INTERFACE_STYLE[type] ?? ""}`}>{type.toUpperCase()}{level ? <span className="opacity-70">· {LEVEL[level] ?? level}</span> : null}</span>;
}

export function Services() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const query = new URLSearchParams();
  for (const k of ["q", "persona", "interface", "catalog"]) { const v = params.get(k); if (v) query.set(k, v); }
  const { data, error, loading } = useApi<{ services: Summary[] }>(`/api/v1/services?${query}`);
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n); };

  return (
    <section>
      <PageHeader eyebrow="Catalog" title="Services">
        Every registered Everpure service, across interfaces. Search finds surfaces, actions, API operations, MCP tools and A2A skills together.
      </PageHeader>

      <form className="card mb-8 flex flex-col gap-3 p-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
        <div className="relative flex-1">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input className="input pl-9" type="search" placeholder="Search capabilities, for example “price preview” or “submit quote”" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        </div>
        <select className="input sm:w-40" value={params.get("persona") ?? ""} onChange={(e) => set("persona", e.target.value)} aria-label="Persona">
          <option value="">Any persona</option><option value="partner">Partner</option><option value="seller">Seller</option><option value="customer">Customer</option>
        </select>
        <select className="input sm:w-40" value={params.get("interface") ?? ""} onChange={(e) => set("interface", e.target.value)} aria-label="Interface">
          <option value="">Any interface</option><option value="a2ui">A2UI</option><option value="api">API</option><option value="mcp">MCP</option><option value="a2a">A2A</option>
        </select>
        <button className="btn btn-primary" type="submit">Search</button>
      </form>

      {loading && <Loading />}
      {error && <ErrorNote>{error}</ErrorNote>}
      {data && !data.services.length && <div className="card card-body text-center text-slate-500">No services match. Try a broader search.</div>}
      <div className="grid gap-5 lg:grid-cols-2">
        {data?.services.map((s) => (
          <Link key={s.id} to={`/services/${s.id}`} className="card group flex flex-col p-6 transition hover:-translate-y-0.5 hover:border-violet-200 hover:shadow-lg hover:shadow-violet-500/10">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="brand-gradient flex size-11 shrink-0 items-center justify-center rounded-xl text-lg font-semibold text-white shadow-md shadow-violet-500/20">{s.name.slice(0, 1)}</span>
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 group-hover:text-violet-700">{s.name}</h2>
                  <p className="font-mono text-xs text-slate-500">{s.id} · v{s.version}</p>
                </div>
              </div>
              <HealthBadge h={s.health} />
            </div>
            <p className="mt-4 flex-1 text-sm leading-relaxed text-slate-600">{s.description}</p>
            <div className="mt-5 flex flex-wrap items-center gap-1.5">
              {s.interfaces.map((i) => <InterfaceChip key={i.type} type={i.type} level={i.level} />)}
              <span className="ml-auto text-xs text-slate-500">{s.owner} · {s.personas.join(", ")}</span>
            </div>
            {s.matches?.some((m) => m.kind !== "service") ? (
              <ul className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
                {s.matches.filter((m) => m.kind !== "service").slice(0, 6).map((m, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2"><span className="badge">{m.interface ?? "service"} {m.kind}</span> <code className="code">{m.name}</code> <span className="text-slate-500">{m.summary}</span></li>
                ))}
              </ul>
            ) : null}
          </Link>
        ))}
      </div>
    </section>
  );
}
