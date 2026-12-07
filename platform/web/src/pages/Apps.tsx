import { Link } from "react-router-dom";
import { useApi } from "../api.js";
import { Code, ErrorNote, Loading, PageHeader } from "../ui.js";

interface App {
  id: string; name: string | null; persona: string; url: string | null; audiences: string[];
  dependencies: { service: string; range: string; renderer: string | null; tokens: string | null; theme: string | null }[];
}

/** Opens in a new tab; the registry page stays where it is. noopener: the app gets no handle on this window. */
export function OpenApp({ url, className = "btn btn-primary" }: { url: string; className?: string }) {
  return (
    <a className={className} href={url} target="_blank" rel="noopener noreferrer">
      Open app
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export function Apps() {
  const { data, error, loading } = useApi<{ apps: App[] }>("/api/v1/apps");
  return (
    <section>
      <PageHeader eyebrow="Built on the registry" title="Apps">
        The portals that use these services. Each gets tokens with its own client credentials and a fixed persona. Builders' sandbox apps are not listed. To add one, ask an admin, or start from the <Code>scaffold_app</Code> MCP tool.
      </PageHeader>
      {loading && <Loading />}
      {error && <ErrorNote>{error}</ErrorNote>}
      {data && !data.apps.length && <div className="card card-body text-center text-slate-500">No apps yet.</div>}
      <div className="grid gap-5 lg:grid-cols-2">
        {data?.apps.map((a) => {
          const services = a.dependencies.length ? a.dependencies.map((d) => d.service) : a.audiences;
          const theme = a.dependencies.find((d) => d.theme)?.theme;
          return (
            <article key={a.id} className="card flex flex-col">
              <div className="card-body flex-1 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">{a.name ?? a.id}</h2>
                    <p className="font-mono text-xs text-slate-500">{a.id}</p>
                  </div>
                  <span className="badge badge-brand">{a.persona}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-sm">
                  <span className="text-slate-500">Uses</span>
                  {services.map((s) => <Link key={s} to={`/services/${s}`} className="badge hover:border-violet-300 hover:text-violet-700">{s}</Link>)}
                  {theme && <span className="badge" title="Theme reported by the app">theme {theme}</span>}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
                {a.url
                  ? <><span className="truncate font-mono text-xs text-slate-500">{new URL(a.url).host}</span><OpenApp url={a.url} /></>
                  : <span className="text-sm text-slate-500">{a.persona === "customer" ? "Opened from a link shared with the customer." : "No address set. An admin can add one."}</span>}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
