import { useState } from "react";
import { tokens, THEMES, TOKENS_VERSION, type Theme } from "@everpure/tokens";
import { Code, PageHeader } from "../ui.js";

export function Design() {
  const [theme, setTheme] = useState<Theme>("pure1");
  const list = tokens[theme];
  const groups = [...new Set(list.map((t) => t.name.split(".")[0]))];
  return (
    <section>
      <PageHeader eyebrow={`@everpure/tokens ${TOKENS_VERSION}`} title="Design tokens">
        Portals theme every component with these tokens; services never send styling. Base Everpure tokens are locked. Tokens marked <span className="badge badge-ok">customizable</span> may be changed by an app. A theme only overrides existing tokens.
      </PageHeader>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div className="inline-flex rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Theme">
          {THEMES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={theme === t} onClick={() => setTheme(t)}
              className={`rounded-lg px-4 py-1.5 font-mono text-sm transition ${theme === t ? "bg-white text-violet-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>{t}</button>
          ))}
        </div>
        <p className="text-sm text-slate-600">Use <Code>import "@everpure/tokens/css/{theme}.css"</Code> and put <Code>data-ep-theme="{theme}"</Code> on your app root.</p>
      </div>
      <div className="space-y-6">
        {groups.map((g) => (
          <div key={g} className="card overflow-hidden">
            <div className="card-head"><h2 className="card-title capitalize">{g}</h2><span className="badge">{list.filter((t) => t.name.split(".")[0] === g).length} tokens</span></div>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Token</th><th>CSS variable</th><th>Value</th><th></th></tr></thead>
                <tbody data-ep-theme={theme}>
                  {list.filter((t) => t.name.split(".")[0] === g).map((t) => (
                    <tr key={t.name}>
                      <td><Code>{t.name}</Code></td>
                      <td className="font-mono text-xs text-slate-500">{t.cssVar}</td>
                      <td>
                        <span className="inline-flex items-center gap-2">
                          {t.type === "color" && <span className="size-5 rounded-md ring-1 ring-slate-900/10" style={{ background: `var(${t.cssVar})` }} />}
                          <Code>{t.value}</Code>
                          {t.overriddenByTheme && <span className="badge badge-brand">theme</span>}
                        </span>
                      </td>
                      <td className="text-right">{t.customizable ? <span className="badge badge-ok">customizable</span> : <span className="text-xs text-slate-400">locked</span>}</td>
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
