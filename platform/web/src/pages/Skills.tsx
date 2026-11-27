import { useApi } from "../api.js";

interface Skill { name: string; title: string; audience: string; description: string; version: string; markdown: string; zip: string; changes: { version: string; date: string; notes: string }[] }

export function Skills() {
  const { data, error } = useApi<{ skills: Skill[] }>("/skills/index.json");
  return (
    <section>
      <h1>Skills</h1>
      <p className="muted prose">Agent skills that teach a coding agent how to use Almanac. Download one into your agent's skills folder, or connect the MCP server at <code>{location.origin}/mcp</code>, which serves the same text.</p>
      {error && <p className="error">{error}</p>}
      <div className="cards">
        {data?.skills.map((s) => (
          <article key={s.name} className="card">
            <h2>{s.title} <span className="tag">{s.version}</span></h2>
            <p className="muted small">For {s.audience}</p>
            <p>{s.description}</p>
            <p><a href={s.zip} download>Download {s.name}.zip</a> · <a href={s.markdown}>View SKILL.md</a></p>
            <h3>Changes</h3>
            <ul>{s.changes.map((c) => <li key={c.version}><code>{c.version}</code> <span className="muted">{c.date}</span> {c.notes}</li>)}</ul>
          </article>
        ))}
      </div>
    </section>
  );
}
