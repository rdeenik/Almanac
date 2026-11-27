import { useApi, ago } from "../api.js";

interface Pkg {
  short: string; name: string; latest: string;
  versions: Record<string, { tarball: string; integrity: string; releasedAt: string; peerDependencies: Record<string, string>; a2ui?: { catalogs: Record<string, string>; protocolVersion: string } }>;
}
const catalogLabel = (id: string) => { const m = /\/a2ui\/catalogs\/([^/]+)\/(v\d+)\//.exec(id); return m ? `${m[1]}/${m[2]}` : id; };

export function Packages() {
  const { data, error } = useApi<{ packages: Pkg[] }>("/api/v1/packages");
  return (
    <section>
      <h1>Packages</h1>
      <p className="muted prose">Frozen tarballs. A published version never changes. Ask <code>POST /api/v1/resolve</code> (or the MCP <code>resolve</code> tool) for the exact versions your services need, rather than picking by hand.</p>
      {error && <p className="error">{error}</p>}
      {data?.packages.map((p) => (
        <article key={p.short} className="card">
          <h2><code>{p.name}</code> <span className="tag">latest {p.latest}</span></h2>
          <pre>npm install {p.versions[p.latest]?.tarball}</pre>
          <table className="data">
            <thead><tr><th>Version</th><th>Catalog coverage</th><th>Peer dependencies</th><th>Released</th></tr></thead>
            <tbody>
              {Object.entries(p.versions).reverse().map(([v, x]) => (
                <tr key={v}>
                  <td><a href={x.tarball}><code>{v}</code></a></td>
                  <td>{x.a2ui ? Object.entries(x.a2ui.catalogs).map(([id, minor]) => <span key={id} className="badge" title={id}>{catalogLabel(id)} up to {minor}</span>) : <span className="muted">n/a</span>}</td>
                  <td className="small">{Object.entries(x.peerDependencies).map(([n, r]) => <div key={n}><code>{n} {r}</code></div>)}</td>
                  <td className="muted">{ago(x.releasedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      ))}
    </section>
  );
}
