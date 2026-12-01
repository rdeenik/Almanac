import { useApi, ago } from "../api.js";
import { Code, ErrorNote, Loading, PageHeader } from "../ui.js";

interface Pkg {
  short: string; name: string; latest: string;
  versions: Record<string, { tarball: string; integrity: string; releasedAt: string; peerDependencies: Record<string, string>; a2ui?: { catalogs: Record<string, string>; protocolVersion: string } }>;
}
const catalogLabel = (id: string) => { const m = /\/a2ui\/catalogs\/([^/]+)\/(v\d+)\//.exec(id); return m ? `${m[1]}/${m[2]}` : id; };

export function Packages() {
  const { data, error, loading } = useApi<{ packages: Pkg[] }>("/api/v1/packages");
  return (
    <section>
      <PageHeader eyebrow="Frozen tarballs" title="Packages">
        A published version never changes. Ask <Code>POST /api/v1/resolve</Code> (or the MCP <Code>resolve</Code> tool) for the exact versions your services need, rather than picking by hand. Downloads need a credential: add <Code>//{location.host}/:_authToken=${"{"}ALMANAC_TOKEN{"}"}</Code> to the app's <Code>.npmrc</Code>, with the app's client secret or your builder key in <Code>ALMANAC_TOKEN</Code>.
      </PageHeader>
      {loading && <Loading />}
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="space-y-6">
        {data?.packages.map((p) => (
          <article key={p.short} className="card overflow-hidden">
            <div className="card-head">
              <h2 className="font-mono text-base font-semibold text-slate-900">{p.name}</h2>
              <span className="badge badge-brand">latest {p.latest}</span>
            </div>
            <div className="p-5">
              <pre className="codeblock"><span className="text-slate-500">$</span> npm install {p.versions[p.latest]?.tarball}</pre>
            </div>
            <div className="overflow-x-auto border-t border-slate-100">
              <table className="tbl">
                <thead><tr><th>Version</th><th>Catalog coverage</th><th>Peer dependencies</th><th>Released</th></tr></thead>
                <tbody>
                  {Object.entries(p.versions).reverse().map(([v, x]) => (
                    <tr key={v}>
                      <td><a className="font-mono font-medium text-violet-700 hover:underline" href={x.tarball}>{v}</a></td>
                      <td><div className="flex flex-wrap gap-1">{x.a2ui ? Object.entries(x.a2ui.catalogs).map(([id, minor]) => <span key={id} className="badge" title={id}>{catalogLabel(id)} up to {minor}</span>) : <span className="text-slate-400">n/a</span>}</div></td>
                      <td className="space-y-0.5 font-mono text-xs text-slate-600">{Object.entries(x.peerDependencies).map(([n, r]) => <div key={n}>{n} {r}</div>)}</td>
                      <td className="whitespace-nowrap text-slate-500">{ago(x.releasedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
