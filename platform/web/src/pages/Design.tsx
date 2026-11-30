import { useSearchParams } from "react-router-dom";
import { base, tokens, THEMES, THEME_META, TOKENS_VERSION, type Theme } from "@purplestar/tokens";
import { Code, PageHeader } from "../ui.js";

type Tab = "base" | Theme;
const isColor = (type: string, value: string) => type === "color" && /^(#|rgb|hsl|color-mix)/.test(value);

function Lock() {
  return <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-label="locked"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;
}

export function Design() {
  const [params, setParams] = useSearchParams();
  const tab = ((params.get("theme") as Tab) ?? "base") satisfies Tab;
  const list = tab === "base" ? base : tokens[tab as Theme] ?? base;
  const groups = [...new Set(list.map((t) => t.group))];
  const customizable = list.filter((t) => t.customizable).length;
  const setTab = (t: Tab) => { const n = new URLSearchParams(params); if (t === "base") n.delete("theme"); else n.set("theme", t); setParams(n, { replace: true }); };

  return (
    <section>
      <PageHeader eyebrow={`@purplestar/tokens ${TOKENS_VERSION}`} title="Design tokens">
        A shared palette and four semantic themes. Portals theme every component with these tokens; services never send styling. Tokens marked <span className="badge badge-ok">customizable</span> may be overridden by an app; everything else is locked.
      </PageHeader>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1" role="tablist" aria-label="Token set">
          {(["base", ...THEMES] as Tab[]).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`rounded-lg px-4 py-1.5 text-sm transition ${tab === t ? "bg-white text-violet-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
              {t === "base" ? "Base palette" : THEME_META[t as Theme].name}
            </button>
          ))}
        </div>
        <p className="text-sm text-slate-600">{list.length} tokens · {customizable} customizable</p>
      </div>

      {tab !== "base" && (
        <div className="card mb-6 overflow-hidden">
          <div className={`ps-theme-${tab} flex flex-wrap items-center gap-6 p-6`}>
            <div className="min-w-0 flex-1">
              <p style={{ fontFamily: "var(--ps-theme-type-family-mono)", fontSize: "var(--ps-theme-type-size-small)", color: "var(--ps-theme-text-muted)" }}>{tab} · {THEME_META[tab as Theme].scheme}</p>
              <p style={{ fontFamily: "var(--ps-theme-type-family-display)", fontSize: "var(--ps-theme-type-size-title)", textTransform: "var(--ps-theme-type-display-transform)" as never, fontWeight: "var(--ps-theme-type-display-weight)" as never }}>{THEME_META[tab as Theme].name}</p>
              <p className="mt-1 max-w-2xl" style={{ color: "var(--ps-theme-text-muted)" }}>{THEME_META[tab as Theme].description}</p>
            </div>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5].map((i) => <span key={i} className="size-6 rounded-full" style={{ background: `var(--chart-series-${i})` }} title={`chart series ${i}`} />)}
            </div>
          </div>
          <div className="border-t border-slate-100 px-6 py-3 text-sm text-slate-600">
            Use <Code>import "@purplestar/tokens/css/{tab}.css"</Code> and put <Code>class="ps-theme-{tab}"</Code> on the area that renders surfaces.
          </div>
        </div>
      )}

      <div className="space-y-6">
        {groups.map((g) => (
          <div key={g} className="card overflow-hidden">
            <div className="card-head"><h2 className="card-title capitalize">{g}</h2><span className="badge">{list.filter((t) => t.group === g).length} tokens</span></div>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Token</th><th>CSS variable</th><th>Value</th><th></th></tr></thead>
                <tbody className={tab === "base" ? "" : `ps-theme-${tab}`} style={{ background: "transparent", color: "inherit", fontFamily: "inherit", fontSize: "inherit" }}>
                  {list.filter((t) => t.group === g).map((t) => (
                    <tr key={t.name}>
                      <td><Code>{t.name}</Code>{t.description && <div className="mt-1 max-w-sm text-xs text-slate-500">{t.description}</div>}</td>
                      <td className="font-mono text-xs text-slate-500">{t.cssVar}</td>
                      <td>
                        <span className="inline-flex items-center gap-2">
                          {isColor(t.type, t.value) && <span className="size-5 shrink-0 rounded-md ring-1 ring-slate-900/10" style={{ background: t.value }} />}
                          <Code>{t.value}</Code>
                        </span>
                      </td>
                      <td className="text-right">{t.customizable ? <span className="badge badge-ok">customizable</span> : <span className="inline-flex items-center gap-1 text-xs text-slate-400"><Lock />locked</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
