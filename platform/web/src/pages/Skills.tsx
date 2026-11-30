import { useApi } from "../api.js";
import { Code, ErrorNote, Loading, PageHeader } from "../ui.js";

interface Skill { name: string; title: string; audience: string; description: string; version: string; markdown: string; zip: string; changes: { version: string; date: string; notes: string }[] }

export function Skills() {
  const { data, error, loading } = useApi<{ skills: Skill[] }>("/skills/index.json");
  return (
    <section>
      <PageHeader eyebrow="For coding agents" title="Skills">
        Agent skills that teach a coding agent how to use Almanac. Download one into your agent's skills folder, point the agent at the SKILL.md URL, or connect the MCP server, which serves the same text.
      </PageHeader>

      <div className="card mb-8 overflow-hidden">
        <div className="card-head"><h2 className="card-title">Connect the MCP server</h2><span className="badge badge-warn">builder sign-in required</span></div>
        <div className="p-5">
          <pre className="codeblock">claude mcp add --transport http almanac {location.origin}/mcp</pre>
          <p className="mt-3 text-sm text-slate-500">Then run <Code>/mcp</Code> and choose Authenticate: your browser opens Almanac's sign-in, where you sign in with your builder email and allow the connection. Access lasts an hour and renews for up to 30 days. Agents without a browser can send a builder key instead, from <Code>ALMANAC_BUILDER_KEY</Code>:</p>
          <pre className="codeblock mt-3">claude mcp add --transport http almanac {location.origin}/mcp \{"\n"}  --header <span className="text-emerald-300">"Authorization: Bearer $ALMANAC_BUILDER_KEY"</span></pre>
          <p className="mt-3 text-sm text-slate-500">No builder access yet? Ask an Almanac admin. Never paste a key into chat.</p>
        </div>
      </div>

      {loading && <Loading />}
      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="grid gap-6 lg:grid-cols-2">
        {data?.skills.map((s) => (
          <article key={s.name} className="card flex flex-col">
            <div className="card-body flex-1">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">For {s.audience}</p>
                  <h2 className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{s.title}</h2>
                </div>
                <span className="badge badge-brand">v{s.version}</span>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">{s.description}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <a className="btn btn-primary" href={s.zip} download>Download {s.name}.zip</a>
                <a className="btn" href={s.markdown}>View SKILL.md</a>
              </div>
            </div>
            <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Changes</h3>
              <ul className="mt-2 space-y-1.5 text-sm">{s.changes.map((c) => <li key={c.version} className="flex gap-3"><Code>{c.version}</Code><span className="whitespace-nowrap text-slate-400">{c.date}</span><span className="text-slate-600">{c.notes}</span></li>)}</ul>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
