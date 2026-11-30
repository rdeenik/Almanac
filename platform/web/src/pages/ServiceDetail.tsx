import type React from "react";
import { Link, useParams } from "react-router-dom";
import { useApi, ago } from "../api.js";
import { HealthBadge, InterfaceChip, LEVEL, type Health } from "./Services.js";
import { Code, EmptyRow, ErrorNote, Loading, Table } from "../ui.js";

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

function Section({ id, title, extra, children }: { id?: string; title: React.ReactNode; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="section-title">{title}{extra}</h2>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt><dd className="mt-1 text-sm text-slate-800">{children}</dd></div>;
}

export function ServiceDetail() {
  const { id } = useParams();
  const { data: d, error, loading } = useApi<Detail>(`/api/v1/services/${id}`);
  if (loading) return <Loading />;
  if (error || !d) return <ErrorNote>{error}</ErrorNote>;
  const m = d.manifest;
  const a2ui = m?.interfaces.a2ui;
  const iface = (t: string) => d.interfaces.find((i) => i.type === t);
  const api = iface("api"), mcp = iface("mcp"), a2a = iface("a2a");

  return (
    <div>
      <nav className="mb-6 text-sm text-slate-500"><Link to="/services" className="hover:text-violet-700">Services</Link> <span className="mx-1">/</span> <span className="text-slate-700">{d.id}</span></nav>

      <div className="card overflow-hidden">
        <div className="brand-gradient h-2" />
        <div className="card-body">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <span className="brand-gradient flex size-14 shrink-0 items-center justify-center rounded-2xl text-2xl font-semibold text-white shadow-lg shadow-violet-500/25">{d.name.slice(0, 1)}</span>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{d.name}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-sm text-slate-500">
                  {d.id}{d.version && <span className="badge badge-brand font-sans">v{d.version}</span>}
                  {d.versionStatus === "deprecated" && <span className="badge badge-bad font-sans">deprecated{d.replacement ? ` → ${d.replacement}` : ""}</span>}
                </p>
              </div>
            </div>
            <HealthBadge h={d.health} />
          </div>
          {m ? <p className="mt-5 max-w-3xl leading-relaxed text-slate-600">{m.description}</p> : <p className="mt-5 text-slate-500">No version registered yet.</p>}
          <dl className="mt-6 grid gap-5 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Owner">{d.owner.team} · <a className="text-violet-700 hover:underline" href={`mailto:${d.owner.contact}`}>{d.owner.contact}</a></Fact>
            <Fact label="Host"><Code>{d.allowedHost}</Code></Fact>
            {m && <Fact label="Personas"><div className="flex flex-wrap gap-1">{m.personas.map((p) => <span key={p} className="badge">{p}</span>)}</div></Fact>}
            {m && <Fact label="Data">{m.dataClassification}</Fact>}
          </dl>
          {d.interfaces.length ? <div className="mt-5 flex flex-wrap gap-1.5">{d.interfaces.map((i) => <a key={i.type} href={`#${i.type}`}><InterfaceChip type={i.type} level={i.level} /></a>)}</div> : null}
        </div>
      </div>

      <Section title="Interfaces">
        <Table head={["Interface", "Support level", "Descriptor", "Checked"]}>
          {d.interfaces.length === 0 ? <EmptyRow cols={4}>No interfaces yet. They appear when the service registers a version.</EmptyRow> : null}
          {d.interfaces.map((i) => (
            <tr key={i.type}><td><a href={`#${i.type}`}><InterfaceChip type={i.type} /></a></td><td>{LEVEL[i.level]} {i.ok ? "" : <span className="badge badge-bad">problem</span>}</td><td><Code>{i.descriptorUrl}</Code></td><td className="text-slate-500">{i.lastChecked ? ago(i.lastChecked) : ""}</td></tr>
          ))}
        </Table>
      </Section>

      {a2ui && (
        <Section id="a2ui" title="A2UI surfaces" extra={<InterfaceChip type="a2ui" />}>
          <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">Endpoint <Code>{a2ui.endpoint}</Code> · catalogs {a2ui.catalogs.map((c) => <span key={c.id} className="badge badge-brand" title={c.id}>{catalogLabel(c.id)} ≥ {c.minVersion}</span>)}
            {d.validationReport?.compatibleRenderers.length ? <> · renders with <Code>@purplestar/a2ui-react {d.validationReport.compatibleRenderers.join(", ")}</Code></> : null}</p>
          <div className="grid gap-4 md:grid-cols-2">
            {a2ui.surfaces.map((s) => (
              <article key={s.id} className="card card-body">
                <h3 className="font-mono text-sm font-semibold text-violet-700">{s.id}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{s.summary}</p>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  {s.scopes.map((x) => <span key={x} className="badge">{x}</span>)}
                  {s.outcomes?.map((o) => <span key={o} className="badge badge-ok">→ {o}</span>)}
                  {s.inputs ? Object.entries(s.inputs).map(([k, v]) => <span key={k} className="badge">{k}: {v}</span>) : null}
                </div>
                <details className="mt-3 text-sm"><summary className="cursor-pointer text-slate-500 hover:text-violet-700">{s.examples.length} example payload(s)</summary><ul className="mt-2 space-y-1">{s.examples.map((e) => <li key={e}><Code>{e}</Code></li>)}</ul></details>
              </article>
            ))}
          </div>
          <h3 className="mb-3 mt-6 text-sm font-semibold text-slate-900">Actions</h3>
          <Table head={["Action", "Scope"]}>{Object.entries(a2ui.actions).map(([k, v]) => <tr key={k}><td><Code>{k}</Code></td><td><Code>{v}</Code></td></tr>)}</Table>
        </Section>
      )}

      {api && (
        <Section id="api" title="API" extra={<span className="badge">{api.descriptor?.title} {api.descriptor?.version}</span>}>
          <p className="mb-4 text-sm text-slate-600">OpenAPI <Code>{api.descriptorUrl}</Code></p>
          {api.descriptor?.error ? <ErrorNote>{api.descriptor.error}</ErrorNote> : (
            <Table head={["Operation", "Summary", "Scopes"]}>{(api.descriptor?.operations ?? []).map((o: any) => (
              <tr key={o.method + o.path}>
                <td className="whitespace-nowrap"><span className={`mr-2 inline-block w-14 rounded-md px-1.5 py-0.5 text-center font-mono text-xs font-semibold ${o.method === "GET" ? "bg-sky-50 text-sky-700" : "bg-emerald-50 text-emerald-700"}`}>{o.method}</span><Code>{o.path}</Code>{o.operationId && <div className="mt-1 text-xs text-slate-500">{o.operationId}</div>}</td>
                <td>{o.summary}{o.description && <div className="mt-1 text-xs text-slate-500">{o.description}</div>}</td>
                <td><Code>{(o.scopes ?? []).join(" ") || "none"}</Code></td>
              </tr>
            ))}</Table>
          )}
        </Section>
      )}

      {mcp && (
        <Section id="mcp" title="MCP" extra={<InterfaceChip type="mcp" level="listed" />}>
          <p className="mb-4 text-sm text-slate-600">Endpoint <Code>{mcp.descriptorUrl}</Code> · {mcp.descriptor?.transport} · {mcp.descriptor?.source}</p>
          <div className="card divide-y divide-slate-100">{(mcp.descriptor?.tools ?? []).map((t: any) => <div key={t.name} className="px-5 py-3 text-sm"><Code>{t.name}</Code> <span className="text-slate-600">{t.description}</span></div>)}</div>
        </Section>
      )}
      {a2a && (
        <Section id="a2a" title="A2A" extra={<InterfaceChip type="a2a" level="listed" />}>
          <p className="mb-4 text-sm text-slate-600">Agent card <Code>{a2a.descriptorUrl}</Code></p>
          <div className="card divide-y divide-slate-100">{(a2a.descriptor?.skills ?? []).map((s: any) => <div key={s.id || s.name} className="px-5 py-3 text-sm"><strong className="font-semibold text-slate-900">{s.name}</strong> <span className="text-slate-600">{s.description}</span></div>)}</div>
        </Section>
      )}

      {m && (
        <Section title="Access">
          <p className="mb-4 text-sm text-slate-600">Token endpoint <Code>{m.auth.tokenEndpoint}</Code> (client credentials). Sandbox apps {m.auth.allowSandboxClients ? <span className="badge badge-ok">allowed</span> : <span className="badge">not allowed</span>}</p>
          <Table head={["Scope", "Meaning"]}>{Object.entries(m.auth.scopes).map(([k, v]) => <tr key={k}><td><Code>{k}</Code></td><td>{v}</td></tr>)}</Table>
        </Section>
      )}

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Versions">
          <Table head={["Version", "Status", "Registered"]}>
            {d.versions.length === 0 ? <EmptyRow cols={3}>No version registered yet.</EmptyRow> : null}
            {d.versions.map((v) => <tr key={v.version}><td><Code>{v.version}</Code></td><td><span className={`badge ${v.status === "active" ? "badge-ok" : v.status === "deprecated" ? "badge-warn" : ""}`}>{v.status}</span>{v.replacement ? ` → ${v.replacement}` : ""}</td><td className="text-slate-500">{ago(v.registeredAt)}</td></tr>)}
          </Table>
        </Section>
        <Section title="Consumers">
          <Table head={["App", "Range", "Renderer", "Theme", "Updated"]}>
            {d.consumers.length === 0 ? <EmptyRow cols={5}>No app has registered a dependency yet.</EmptyRow> : null}
            {d.consumers.map((c) => <tr key={c.appId}><td><Code>{c.appId}</Code></td><td>{c.range}</td><td>{c.renderer}</td><td>{c.theme}</td><td className="text-slate-500">{ago(c.updatedAt)}</td></tr>)}
          </Table>
        </Section>
      </div>

      {d.validationReport?.warnings.length ? (
        <Section title="Registration warnings">
          <div className="callout callout-warn"><ul className="list-disc space-y-1 pl-5">{d.validationReport.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>
        </Section>
      ) : null}
    </div>
  );
}
