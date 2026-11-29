import { useState, type CSSProperties } from "react";
import { createComponentImplementation } from "@a2ui/react";
import { BadgeApi, StatGridApi, DataTableApi, ProductHeaderApi, SummaryCardListApi } from "../apis";
import { arr, fmtNum } from "./shared";

export const Badge = createComponentImplementation(BadgeApi, ({ props }) => {
  const tone = props.tone ?? "neutral";
  return typeof props.action === "function" ? (
    <button type="button" className="ep2-pill" data-tone={tone} onClick={() => props.action?.()}>
      {props.label}
    </button>
  ) : (
    <span className="ep2-pill" data-tone={tone}>
      {props.label}
    </span>
  );
});

export const StatGrid = createComponentImplementation(StatGridApi, ({ props }) => (
  <dl
    className="ep2-specgrid"
    style={props.columns ? { gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))` } : undefined}
  >
    {arr(props.items).map((it, i) => (
      <div className="ep2-spec" key={`${it.label}-${i}`}>
        <dt>{it.label}</dt>
        <dd>
          <span className="ep2-spec-value">{fmtNum(it.value)}</span>
          {it.tag ? <span className="ep2-tag">{it.tag}</span> : null}
        </dd>
        {it.note ? <dd className="ep2-spec-note">{it.note}</dd> : null}
      </div>
    ))}
  </dl>
));

export const DataTable = createComponentImplementation(DataTableApi, ({ props }) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const cols = arr(props.columns);
  const rows = arr(props.rows);
  // Wide tables keep the first column (or an unlabelled index column plus the next) in view while scrolling.
  const sticky = cols.length > 4 ? (cols[0]?.width && !cols[0]?.label ? 2 : 1) : 0;
  const cellStyle = (i: number, c: any): CSSProperties | undefined => {
    const w = c.width ? { width: c.width, minWidth: c.width } : {};
    return i < sticky ? { ...w, left: i === 0 ? 0 : cols[0].width } : c.width ? w : undefined;
  };
  const cellProps = (i: number, c: any) => ({
    "data-align": c.align ?? "start",
    "data-sticky": i < sticky ? (i === sticky - 1 ? "last" : "true") : undefined,
    style: cellStyle(i, c),
  });
  let hide = false;
  return (
    <div className="ep2-dt-wrap">
      <table className="ep2-dt" data-dense={!!props.dense}>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th key={c.key} scope="col" {...cellProps(i, c)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => {
            const id = String(r.id ?? ri);
            if (r.kind === "group") hide = !!collapsed[id];
            else if (r.kind !== "sub") hide = false;
            if (r.kind === "sub" && hide) return null;
            if (r.kind === "group") {
              return (
                <tr key={id} className="ep2-dt-group">
                  <td colSpan={cols.length || 1}>
                    <button type="button" aria-expanded={!collapsed[id]} onClick={() => setCollapsed({ ...collapsed, [id]: !collapsed[id] })}>
                      <span aria-hidden="true" className="ep2-chev" data-open={!collapsed[id]} />
                      {cols.slice(0, 2).map((c) => (
                        <span key={c.key}>{fmtNum(r.cells?.[c.key] ?? "")}</span>
                      ))}
                    </button>
                  </td>
                </tr>
              );
            }
            return (
              <tr key={id} data-kind={r.kind ?? "item"}>
                {cols.map((c, i) => (
                  <td key={c.key} {...cellProps(i, c)}>
                    {fmtNum(r.cells?.[c.key] ?? "")}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
});

export const ProductHeader = createComponentImplementation(ProductHeaderApi, ({ props }) => (
  <div className="ep2-phead">
    <div className="ep2-phead-title">
      <span className="ep2-phead-name">{props.name}</span>
      {props.tag ? <span className="ep2-tag">{props.tag}</span> : null}
    </div>
    {arr(props.specs).length ? (
      <ul className="ep2-phead-specs">
        {arr(props.specs).map((s, i) => (
          <li key={i}>
            <span>{s.label}</span>
            <b>{fmtNum(s.value)}</b>
          </li>
        ))}
      </ul>
    ) : null}
    {arr(props.meta).length ? (
      <ul className="ep2-phead-meta">
        {arr(props.meta).map((s, i) => (
          <li key={i}>
            <span>{s.label}:</span> <b>{fmtNum(s.value)}</b>
          </li>
        ))}
      </ul>
    ) : null}
  </div>
));

export const SummaryCardList = createComponentImplementation(SummaryCardListApi, ({ props }) => (
  <div className="ep2-sclist">
    {arr(props.items).map((it, i) => (
      <article key={it.id ?? i} className="ep2-sc" data-selected={String(props.selected ?? "") === String(it.id)}>
        <div className="ep2-sc-top">
          <span>{it.subtitle}</span>
          <span>{it.qty != null ? `Qty ${fmtNum(it.qty)}` : ""}</span>
          <b>{fmtNum(it.price ?? "")}</b>
        </div>
        <div className="ep2-sc-title">
          <span>{it.title}</span>
          {it.tag ? <span className="ep2-tag">{it.tag}</span> : null}
        </div>
        {arr(it.groups).map((g, gi) => (
          <div key={gi} className="ep2-sc-group" data-tinted={!!g.title}>
            {g.title ? <div className="ep2-sc-gtitle">{g.title}</div> : null}
            <ul>
              {arr(g.lines).map((l, li) => (
                <li key={li}>
                  <span className="ep2-sc-sku">
                    {l.sku}
                    {l.term ? <em>Term: {l.term}</em> : null}
                  </span>
                  <span>Qty {fmtNum(l.qty)}</span>
                  <b>{fmtNum(l.price ?? "")}</b>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </article>
    ))}
  </div>
));
