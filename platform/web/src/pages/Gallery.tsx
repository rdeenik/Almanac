import { useMemo, useState } from "react";
import { createRenderer } from "@everpure/a2ui-react";
import { COMPONENT_SAMPLES, sampleMessages, type ComponentSample } from "@everpure/catalogs";
import { CATALOG_IDS } from "@everpure/contracts";
import { PageHeader } from "../ui.js";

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
    <div className="gallery-cell rounded-xl p-4 ring-1 ring-slate-200" data-ep-theme={theme} style={{ background: "var(--ep-color-bg)" }}>
      <r.Surface surfaceId={id} />
    </div>
  );
}

export function Gallery() {
  const [renderer, setRenderer] = useState<"full" | "sales-1.0">("full");
  return (
    <section>
      <PageHeader eyebrow="Catalog sales/v1 and core/v1" title="Components">
        Every catalog component in every theme, with illustrative sample data. Same payload, three themes.
      </PageHeader>
      <div className="mb-8 flex flex-wrap items-center gap-4">
        <nav className="flex flex-wrap gap-1.5">
          {COMPONENT_SAMPLES.map((s) => <a key={s.component} href={`#${s.component}`} className="badge hover:bg-violet-50 hover:text-violet-700 hover:ring-violet-200">{s.component}</a>)}
        </nav>
        <label className="check ml-auto">
          <input type="checkbox" checked={renderer === "sales-1.0"} onChange={(e) => setRenderer(e.target.checked ? "sales-1.0" : "full")} />
          Renderer that only covers sales/v1 1.0
        </label>
      </div>
      <div className="space-y-6">
        {COMPONENT_SAMPLES.map((s) => (
          <article key={s.component} className="card scroll-mt-24" id={s.component}>
            <div className="card-head">
              <h2 className="card-title">{s.component}</h2>
              <div className="flex gap-1.5"><span className="badge badge-brand">{s.catalog}/v1</span><span className="badge">since {s.since}</span></div>
            </div>
            <div className="grid gap-4 p-5 lg:grid-cols-3">
              {THEMES.map((t) => (
                <div key={t} className="min-w-0">
                  <div className="mb-2 font-mono text-xs text-slate-500">{t}</div>
                  <SampleCell sample={s} theme={t} renderer={renderer} />
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
