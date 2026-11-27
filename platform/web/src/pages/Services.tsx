import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApi, ago } from "../api.js";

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
  return <span className={`badge ${h.ok ? "ok" : "bad"}`} title={`checked ${ago(h.checkedAt)}${h.error ? `: ${h.error}` : ""}`}>{h.ok ? "healthy" : "unhealthy"}{h.latencyMs != null ? ` · ${h.latencyMs} ms` : ""}</span>;
}
export const LEVEL: Record<string, string> = { validated: "Validated", documented: "Documented", listed: "Listed" };

export function Services() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const query = new URLSearchParams();
  for (const k of ["q", "persona", "interface", "catalog"]) { const v = params.get(k); if (v) query.set(k, v); }
  const { data, error, loading } = useApi<{ services: Summary[] }>(`/api/v1/services?${query}`);
  const set = (k: string, v: string) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n); };

  return (
    <section>
      <h1>Services</h1>
      <p className="muted">Every registered Everpure service, across interfaces. Search finds surfaces, actions, API operations, MCP tools and A2A skills together.</p>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); set("q", q.trim()); }}>
        <input type="search" placeholder="Search capabilities, for example “price preview” or “submit quote”" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
        <select value={params.get("persona") ?? ""} onChange={(e) => set("persona", e.target.value)} aria-label="Persona">
          <option value="">Any persona</option><option value="partner">Partner</option><option value="seller">Seller</option><option value="customer">Customer</option>
        </select>
        <select value={params.get("interface") ?? ""} onChange={(e) => set("interface", e.target.value)} aria-label="Interface">
          <option value="">Any interface</option><option value="a2ui">A2UI</option><option value="api">API</option><option value="mcp">MCP</option><option value="a2a">A2A</option>
        </select>
        <button type="submit">Search</button>
      </form>
      {loading && <p className="muted">Loading…</p>}
      {error && <p className="error">{error}</p>}
      {data && !data.services.length && <p className="muted">No services match.</p>}
      <div className="cards">
        {data?.services.map((s) => (
          <article key={s.id} className="card">
            <header>
              <h2><Link to={`/services/${s.id}`}>{s.name}</Link> <span className="tag">{s.id}</span> <span className="tag">{s.version}</span></h2>
              <HealthBadge h={s.health} />
            </header>
            <p>{s.description}</p>
            <p className="muted small">
              Owner {s.owner} · personas {s.personas.join(", ")} · {s.interfaces.map((i) => <span key={i.type} className="badge">{i.type} · {LEVEL[i.level]}</span>)}
            </p>
            {s.matches?.length ? (
              <ul className="matches">
                {s.matches.filter((m) => m.kind !== "service").slice(0, 6).map((m, i) => (
                  <li key={i}><span className="badge">{m.interface ?? "service"} {m.kind}</span> <code>{m.name}</code> <span className="muted">{m.summary}</span></li>
                ))}
              </ul>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
