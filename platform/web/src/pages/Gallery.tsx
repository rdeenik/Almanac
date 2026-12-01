import { useMemo, useState } from "react";
import { createRenderer } from "@purplestar/a2ui-react";
import { COMPONENT_SAMPLES, sampleMessages, type ComponentSample } from "@purplestar/catalogs";
import { CATALOG_IDS } from "@purplestar/contracts";
import { PageHeader } from "../ui.js";
import { GalleryV2 } from "./GalleryV2.js";

const THEMES = ["helix", "command-center", "classic"] as const;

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
    <div className="gallery-cell rounded-xl p-4 ring-1 ring-slate-200" data-ps-theme={theme} style={{ background: "var(--ps-color-bg)" }}>
      <r.Surface surfaceId={id} />
    </div>
  );
}

export function Gallery() {
  const [catalog, setCatalog] = useState<"v2" | "v1">("v2");
  return (
    <section>
      <PageHeader eyebrow="Catalogs" title="Components">
        Every catalog component with its agent instructions and properties, rendered live from illustrative example payloads.
      </PageHeader>
      <div className="mb-6 inline-flex rounded-xl bg-slate-100 p-1" role="tablist">
        {([["v2", "sales/v2 2.0"], ["v1", "sales/v1 and core/v1 1.0"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={catalog === k} onClick={() => setCatalog(k)} className={`rounded-lg px-4 py-1.5 text-sm ${catalog === k ? "bg-white text-violet-700 shadow-sm" : "text-slate-600"}`}>{label}</button>
        ))}
      </div>
      {catalog === "v2" ? <GalleryV2 /> : <GalleryV1 />}
    </section>
  );
}

function GalleryV1() {
  const [renderer, setRenderer] = useState<"full" | "sales-1.0">("full");
  return (
    <section>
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
