import { useState } from "react";
import { tokens, THEMES, TOKENS_VERSION, type Theme } from "@everpure/tokens";

export function Design() {
  const [theme, setTheme] = useState<Theme>("pure1");
  const list = tokens[theme];
  const groups = [...new Set(list.map((t) => t.name.split(".")[0]))];
  return (
    <section>
      <h1>Design tokens <span className="tag">@everpure/tokens {TOKENS_VERSION}</span></h1>
      <p className="muted prose">Portals theme every component with these tokens; services never send styling. Base Everpure tokens are locked. Tokens marked <span className="badge ok">customizable</span> may be changed by an app. A theme only overrides existing tokens.</p>
      <div className="toggle" role="radiogroup" aria-label="Theme">
        {THEMES.map((t) => <label key={t}><input type="radio" checked={theme === t} onChange={() => setTheme(t)} /> <code>{t}</code></label>)}
      </div>
      <p className="small">Use: <code>import "@everpure/tokens/css/{theme}.css"</code> and put <code>data-ep-theme="{theme}"</code> on your app root.</p>
      <div data-ep-theme={theme} className="design-preview">
        {groups.map((g) => (
          <div key={g}>
            <h2>{g}</h2>
            <table className="data">
              <thead><tr><th>Token</th><th>CSS variable</th><th>Value</th><th></th></tr></thead>
              <tbody>
                {list.filter((t) => t.name.split(".")[0] === g).map((t) => (
                  <tr key={t.name}>
                    <td><code>{t.name}</code></td>
                    <td><code>{t.cssVar}</code></td>
                    <td>
                      {t.type === "color" && <span className="swatch" style={{ background: `var(${t.cssVar})` }} />}
                      <code>{t.value}</code>
                      {t.overriddenByTheme && <span className="muted small"> (theme)</span>}
                    </td>
                    <td>{t.customizable ? <span className="badge ok">customizable</span> : <span className="muted small">locked</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </section>
  );
}
