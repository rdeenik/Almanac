import type React from "react";
import { Link, useParams } from "react-router-dom";
import { useApi, ago } from "../api.js";
import { HealthBadge, LEVEL, type Health } from "./Services.js";

interface Surface { id: string; summary: string; scopes: string[]; outcomes?: string[]; inputs?: Record<string, string>; examples: string[] }
interface Detail {
  id: string; name: string; owner: { team: string; contact: string }; status: string; allowedHost: string;
  version: string | null; versionStatus: string | null; replacement: string | null; registeredAt: string | null;
  manifest: null | {
    description: string; personas: string[]; channel: string; dataClassification: string;
    auth: { tokenEndpoint: string; scopes: Record<string, string>; allowSandboxClients?: boolean };
    interfaces: { a2ui?: { endpoint: string; catalogs: { id: string; minVersion: string }[]; surfaces: Surface[]; actions: Record<string, string> } };
  };
  interfaces: { type: string; level: string; ok: boolean; descriptorUrl: string | null; lastChecked: string | null; descriptor: any }[];
  validationReport: null | { warnings: string[]; compatibleRenderers: string[] };
  versions: { version: string; status: string; replacement: string | null; registeredAt: string }[];
  health: Health | null;
  consumers: { appId: string; range: string; renderer: string | null; tokens: string | null; theme: string | null; updatedAt: string }[];
}

const catalogLabel = (id: string) => { const m = /\/a2ui\/catalogs\/([^/]+)\/(v\d+)\//.exec(id); return m ? `${m[1]}/${m[2]}` : id; };

export function ServiceDetail() {
  const { id } = useParams();
  const { data: d, error, loading } = useApi<Detail>(`/api/v1/services/${id}`);
  if (loading) return <p className="muted">Loading…</p>;
  if (error || !d) return <p className="error">{error}</p>;
  const m = d.manifest;
  const a2ui = m?.interfaces.a2ui;
  const iface = (t: string) => d.interfaces.find((i) => i.type === t);
  const api = iface("api"), mcp = iface("mcp"), a2a = iface("a2a");

  return (
    <section>
      <p className="muted small"><Link to="/services">Services</Link> / {d.id}</p>
      <h1>{d.name} <span className="tag">{d.id}</span> {d.version && <span className="tag">{d.version}</span>} {d.versionStatus === "deprecated" && <span className="badge bad">deprecated{d.replacement ? ` → ${d.replacement}` : ""}</span>}</h1>
      {m ? <p>{m.description}</p> : <p className="muted">No version registered yet.</p>}
      <p className="small">
        <HealthBadge h={d.health} /> Owner <strong>{d.owner.team}</strong> (<a href={`mailto:${d.owner.contact}`}>{d.owner.contact}</a>) · host <code>{d.allowedHost}</code>
        {m && <> · personas {m.personas.join(", ")} · data {m.dataClassification}</>}
      </p>

      <h2>Interfaces</h2>
      <table className="data">
        <thead><tr><th>Interface</th><th>Support level</th><th>Descriptor</th><th>Checked</th></tr></thead>
        <tbody>
          {d.interfaces.length === 0 ? <EmptyRow cols={4}>No interfaces yet. They appear when the service registers a version.</EmptyRow> : null}
          {d.interfaces.map((i) => (
            <tr key={i.type}><td><a href={`#${i.type}`}>{i.type}</a></td><td>{LEVEL[i.level]} {i.ok ? "" : <span className="badge bad">problem</span>}</td><td><code>{i.descriptorUrl}</code></td><td className="muted">{i.lastChecked ? ago(i.lastChecked) : ""}</td></tr>
          ))}
        </tbody>
      </table>

      {a2ui && (
        <>
          <h2 id="a2ui">A2UI surfaces</h2>
          <p className="small">Endpoint <code>{a2ui.endpoint}</code> · catalogs {a2ui.catalogs.map((c) => <span key={c.id} className="badge" title={c.id}>{catalogLabel(c.id)} ≥ {c.minVersion}</span>)}
            {d.validationReport?.compatibleRenderers.length ? <> · renders with @everpure/a2ui-react {d.validationReport.compatibleRenderers.join(", ")}</> : null}</p>
          {a2ui.surfaces.map((s) => (
            <article key={s.id} className="card">
              <h3><code>{s.id}</code></h3>
              <p>{s.summary}</p>
              <p className="small muted">
                Scopes {s.scopes.join(", ")}{s.outcomes?.length ? <> · outcomes {s.outcomes.map((o) => <code key={o}>{o} </code>)}</> : null}
                {s.inputs ? <> · inputs {Object.entries(s.inputs).map(([k, v]) => <code key={k}>{k}: {v} </code>)}</> : null}
              </p>
              <details><summary>{s.examples.length} example payload(s)</summary><ul>{s.examples.map((e) => <li key={e}><code>{e}</code></li>)}</ul></details>
            </article>
          ))}
          <h3>Actions</h3>
          <table className="data"><thead><tr><th>Action</th><th>Scope</th></tr></thead>
            <tbody>{Object.entries(a2ui.actions).map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td><code>{v}</code></td></tr>)}</tbody></table>
        </>
      )}

      {api && (
        <>
          <h2 id="api">API <span className="tag">{api.descriptor?.title} {api.descriptor?.version}</span></h2>
          <p className="small">OpenAPI <code>{api.descriptorUrl}</code></p>
          {api.descriptor?.error ? <p className="error">{api.descriptor.error}</p> : (
            <table className="data"><thead><tr><th>Operation</th><th>Summary</th><th>Scopes</th></tr></thead>
              <tbody>{(api.descriptor?.operations ?? []).map((o: any) => (
                <tr key={o.method + o.path}><td><code>{o.method} {o.path}</code>{o.operationId && <div className="muted small">{o.operationId}</div>}</td><td>{o.summary}{o.description && <div className="muted small">{o.description}</div>}</td><td><code>{(o.scopes ?? []).join(" ") || "none"}</code></td></tr>
              ))}</tbody></table>
          )}
        </>
      )}

      {mcp && (
        <>
          <h2 id="mcp">MCP <span className="tag">Listed</span></h2>
          <p className="small">Endpoint <code>{mcp.descriptorUrl}</code> · {mcp.descriptor?.transport} · {mcp.descriptor?.source}</p>
          <ul>{(mcp.descriptor?.tools ?? []).map((t: any) => <li key={t.name}><code>{t.name}</code> <span className="muted">{t.description}</span></li>)}</ul>
        </>
      )}
      {a2a && (
        <>
          <h2 id="a2a">A2A <span className="tag">Listed</span></h2>
          <p className="small">Agent card <code>{a2a.descriptorUrl}</code></p>
          <ul>{(a2a.descriptor?.skills ?? []).map((s: any) => <li key={s.id || s.name}><strong>{s.name}</strong> <span className="muted">{s.description}</span></li>)}</ul>
        </>
      )}

      {m && (
        <>
          <h2>Access</h2>
          <p className="small">Token endpoint <code>{m.auth.tokenEndpoint}</code> (client credentials). Sandbox apps {m.auth.allowSandboxClients ? "allowed" : "not allowed"}.</p>
          <table className="data"><thead><tr><th>Scope</th><th>Meaning</th></tr></thead>
            <tbody>{Object.entries(m.auth.scopes).map(([k, v]) => <tr key={k}><td><code>{k}</code></td><td>{v}</td></tr>)}</tbody></table>
        </>
      )}

      <h2>Versions</h2>
      <table className="data"><thead><tr><th>Version</th><th>Status</th><th>Registered</th></tr></thead>
        <tbody>{d.versions.length === 0 ? <EmptyRow cols={3}>No version registered yet.</EmptyRow> : null}{d.versions.map((v) => <tr key={v.version}><td><code>{v.version}</code></td><td>{v.status}{v.replacement ? ` → ${v.replacement}` : ""}</td><td className="muted">{ago(v.registeredAt)}</td></tr>)}</tbody></table>

      <h2>Consumers</h2>
      {d.consumers.length ? (
        <table className="data"><thead><tr><th>App</th><th>Range</th><th>Renderer</th><th>Theme</th><th>Updated</th></tr></thead>
          <tbody>{d.consumers.map((c) => <tr key={c.appId}><td><code>{c.appId}</code></td><td>{c.range}</td><td>{c.renderer}</td><td>{c.theme}</td><td className="muted">{ago(c.updatedAt)}</td></tr>)}</tbody></table>
      ) : <p className="muted">No app has registered a dependency yet.</p>}

      {d.validationReport?.warnings.length ? (<><h2>Registration warnings</h2><ul>{d.validationReport.warnings.map((w, i) => <li key={i} className="muted">{w}</li>)}</ul></>) : null}
    </section>
  );
}

/** One muted line instead of a bare table header. */
export function EmptyRow({ cols, children }: { cols: number; children: React.ReactNode }) {
  return <tr><td colSpan={cols} className="muted empty">{children}</td></tr>;
}
