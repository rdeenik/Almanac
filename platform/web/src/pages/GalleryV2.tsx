import { useMemo, useState } from "react";
import { createRenderer } from "@purplestar/a2ui-react";
import { catalogAt, type CatalogDoc } from "@purplestar/catalogs";
import { PLATFORM_URL } from "@purplestar/contracts";
import quoteExamples from "@purplestar/catalogs/examples/quote/examples.json";
import agentExamples from "@purplestar/catalogs/examples/quote-agent/examples.json";

type Example = { title: string; messages: Record<string, unknown>[] };
const THEMES = ["helix", "command-center", "classic", "proposal", "daylight", "dusk"] as const;
const materialize = (e: Example[]) => JSON.parse(JSON.stringify(e).split("{{PLATFORM_URL}}").join(PLATFORM_URL)) as Example[];
const EXAMPLES = [...materialize(quoteExamples as Example[]), ...materialize(agentExamples as Example[])];

/** One live preview of a stored example payload. Previews never call a service; actions are only logged. */
function Preview({ example, theme, onAction }: { example: Example; theme: string; onAction: (name: string) => void }) {
  const id = String((example.messages[0] as { createSurface?: { surfaceId: string } }).createSurface?.surfaceId ?? "x");
  const r = useMemo(() => {
    const r = createRenderer({ theme, onAction: (a) => { onAction(a.name); } });
    r.process(example.messages as never);
    return r;
  }, [example, theme, onAction]);
  return <r.Surface surfaceId={id} className="block min-h-16 rounded-xl p-4 ring-1 ring-slate-200" />;
}

function props(doc: CatalogDoc, name: string) {
  const def = doc.components[name] as { allOf?: { properties?: Record<string, { description?: string }>; required?: string[] }[]; properties?: Record<string, { description?: string }>; required?: string[] };
  const body = def.allOf ? [...def.allOf].reverse().find((x) => x.properties) : def;
  return Object.entries(body?.properties ?? {}).filter(([k]) => k !== "component").map(([k, v]) => ({ name: k, required: (body?.required ?? []).includes(k), description: v.description ?? "" }));
}

/** sales/v2 2.0 (and the core/v1 1.1 additions): instructions, properties and a live example per component. */
export function GalleryV2() {
  const doc = useMemo(() => catalogAt("sales", 2, "2.0")!, []);
  const [theme, setTheme] = useState<(typeof THEMES)[number]>("helix");
  const [log, setLog] = useState<string[]>([]);
  const onAction = useMemo(() => (name: string) => setLog((l) => [name, ...l].slice(0, 5)), []);
  const names = Object.keys(doc.components);
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {THEMES.map((t) => <button key={t} type="button" onClick={() => setTheme(t)} className={`rounded-lg px-3 py-1.5 font-mono text-sm ${theme === t ? "bg-white text-violet-700 shadow-sm" : "text-slate-600"}`}>{t}</button>)}
        </div>
        <span className="text-sm text-slate-500">Previews render stored example payloads. Actions you trigger are logged here, never sent: {log.length ? <code className="code">{log.join(", ")}</code> : "none yet"}</span>
      </div>
      <nav className="mb-6 flex flex-wrap gap-1.5">{names.map((n) => <a key={n} href={`#v2-${n}`} className="badge hover:bg-violet-50 hover:text-violet-700">{n}</a>)}</nav>
      <div className="space-y-6">
        {names.map((n) => {
          const meta = (doc.components[n] as { description?: string; metadata?: { extensions?: { purplestar?: { instructions?: string } } } });
          const example = EXAMPLES.find((e) => e.title === n);
          return (
            <article key={n} id={`v2-${n}`} className="card scroll-mt-24">
              <div className="card-head">
                <h2 className="card-title">{n}</h2>
                <div className="flex gap-1.5"><span className="badge badge-brand">sales@2.0</span><span className="badge">since 2.0</span></div>
              </div>
              <div className="grid gap-6 p-5 lg:grid-cols-2">
                <div className="min-w-0 space-y-4">
                  <p className="text-sm text-slate-700">{meta.description}</p>
                  {meta.metadata?.extensions?.purplestar?.instructions && <div className="callout callout-info"><strong>Agent instructions.</strong> {meta.metadata.extensions.purplestar.instructions}</div>}
                  <div className="table-wrap"><table className="tbl"><thead><tr><th>Property</th><th>Description</th></tr></thead>
                    <tbody>{props(doc, n).map((p) => <tr key={p.name}><td className="whitespace-nowrap"><code className="code">{p.name}</code>{p.required ? <span className="text-rose-600"> *</span> : null}</td><td className="text-xs text-slate-600">{p.description}</td></tr>)}</tbody></table></div>
                </div>
                <div className="min-w-0">
                  {example ? <Preview example={example} theme={theme} onAction={onAction} /> : <p className="text-sm text-slate-400">No stored example for this component.</p>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
