import { useMemo, useState } from "react";
import { createRenderer } from "@everpure/a2ui-react";
import { COMPONENT_SAMPLES, sampleMessages, type ComponentSample } from "@everpure/catalogs";
import { CATALOG_IDS } from "@everpure/contracts";

const THEMES = ["helix", "command-center", "pure1"] as const;

function SampleCell({ sample, theme, renderer }: { sample: ComponentSample; theme: string; renderer: "full" | "sales-1.0" }) {
  const id = `${sample.component}-${theme}-${renderer}`;
  const r = useMemo(() => {
    const r = createRenderer({
      theme,
      catalogs: renderer === "full" ? undefined : [{ id: CATALOG_IDS.core }, { id: CATALOG_IDS.sales, version: "1.0" }],
      onAction: () => undefined,
    });
    r.process(sampleMessages(sample, id));
    return r;
  }, [sample, theme, renderer, id]);
  return (
    <div className="gallery-cell" data-ep-theme={theme}>
      <r.Surface surfaceId={id} />
    </div>
  );
}

export function Gallery() {
  const [renderer, setRenderer] = useState<"full" | "sales-1.0">("full");
  return (
    <section>
      <h1>Components</h1>
      <p className="muted">Every catalog component in every theme, with illustrative sample data. Same payload, three themes.</p>
      <label className="toggle">
        <input type="checkbox" checked={renderer === "sales-1.0"} onChange={(e) => setRenderer(e.target.checked ? "sales-1.0" : "full")} />
        Render with a renderer that only covers sales/v1 1.0 (shows the placeholder for 1.1 components)
      </label>
      {COMPONENT_SAMPLES.map((s) => (
        <article key={s.component} className="gallery-row" id={s.component}>
          <h2>
            {s.component} <span className="tag">{s.catalog}/v1</span> <span className="tag">since {s.since}</span>
          </h2>
          <div className="gallery-grid">
            {THEMES.map((t) => (
              <div key={t}>
                <div className="gallery-theme">{t}</div>
                <SampleCell sample={s} theme={t} renderer={renderer} />
              </div>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
