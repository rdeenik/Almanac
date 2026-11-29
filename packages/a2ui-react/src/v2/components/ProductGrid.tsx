import { createComponentImplementation } from "@a2ui/react";
import { ProductGridApi } from "../apis";
import { arr, fmtNum } from "./shared";

/** An empty or missing facet filter shows everything. */
const inSet = (sel: unknown, v: unknown) => !Array.isArray(sel) || sel.length === 0 || sel.map(String).includes(String(v));

function ProductArt() {
  return (
    <svg viewBox="0 0 240 56" className="ep2-pimg" aria-hidden="true">
      <rect width="240" height="56" rx="4" className="ep2-pimg-body" />
      {Array.from({ length: 14 }, (_, i) => (
        <rect key={i} x={26 + i * 14} y="10" width="8" height="36" rx="1.5" className="ep2-pimg-slot" />
      ))}
      <rect x="4" y="12" width="14" height="32" rx="2" className="ep2-pimg-ear" />
      <rect x="222" y="12" width="14" height="32" rx="2" className="ep2-pimg-ear" />
    </svg>
  );
}

export const ProductGrid = createComponentImplementation(ProductGridApi, ({ props }) => {
  const q = String(props.query ?? "").trim().toLowerCase();
  const raw = props.capacity as unknown;
  const cap = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  const shown = arr(props.items).filter(
    (it) =>
      inSet(props.skuType, it.facets?.skuType) &&
      inSet(props.family, it.facets?.family) &&
      inSet(props.line, it.facets?.line) &&
      inSet(props.generation, it.facets?.generation) &&
      (!q || `${it.title ?? ""} ${it.tag ?? ""} ${it.id ?? ""}`.toLowerCase().includes(q)) &&
      (cap === null || !it.range || (cap >= it.range.lo && cap <= it.range.hi)),
  );
  const pick = (id: string) => {
    props.setSelected?.(id);
    props.action?.();
  };
  return (
    <div className="ep2-pgrid" data-layout={props.layout === "list" ? "list" : "grid"}>
      {shown.length === 0 ? <p className="ep2-muted">No products match these filters.</p> : null}
      {shown.map((it) => {
        const on = String(props.selected ?? "") === String(it.id);
        const r = it.range;
        const span = r && r.max > r.min ? r.max - r.min : 0;
        return (
          <article key={it.id} className="ep2-pcard" data-selected={on}>
            <button
              type="button"
              className="ep2-pcard-add"
              aria-label={on ? `${it.title} ${it.tag ?? ""} is selected` : `Select ${it.title} ${it.tag ?? ""}`}
              aria-pressed={on}
              onClick={() => pick(String(it.id))}
            >
              <span aria-hidden="true">{on ? "✓" : "+"}</span>
            </button>
            <ProductArt />
            <h4>
              <span>{it.title}</span> {it.tag ? <span className="ep2-tag">{it.tag}</span> : null}
            </h4>
            {arr(it.stats).length ? (
              <dl className="ep2-pcard-stats">
                {arr(it.stats).map((s, i) => (
                  <div key={i}>
                    <dt>{s.label}</dt>
                    <dd>{fmtNum(s.value)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {r ? (
              <div className="ep2-prange">
                <div className="ep2-prange-label">
                  <span>{r.label}</span>
                  <span>
                    {fmtNum(r.lo)} – {fmtNum(r.hi)}
                  </span>
                </div>
                <div className="ep2-prange-track">
                  <i
                    style={
                      span
                        ? { left: `${((r.lo - r.min) / span) * 100}%`, width: `${((r.hi - r.lo) / span) * 100}%` }
                        : { left: 0, width: "100%" }
                    }
                  />
                </div>
              </div>
            ) : null}
            {it.price !== undefined ? (
              <div className="ep2-pcard-price">
                <span>{it.priceLabel}</span>
                <b>{fmtNum(it.price)}</b>
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
});
