import { createComponentImplementation } from "@a2ui/react";
import { OptionTableApi, OptionTableV12Api } from "../apis";
import { asArray, formatCell } from "../format";

type Props = {
  columns?: Array<{ key: string; label: string; align?: "start" | "end"; format?: "text" | "currency" | "number" }>;
  rows?: unknown;
  rowKey?: string;
  selected?: string;
  selectable?: boolean;
  currency?: string;
  setSelected?: (v: string) => void;
  action?: () => void;
};

function render({ props }: { props: Props }) {
  const rowKey = props.rowKey ?? "id";
  const rows = asArray<Record<string, any>>(props.rows);
  const canSelect = typeof props.setSelected === "function" && props.selected !== undefined;
  const selectable = props.selectable === undefined ? canSelect : props.selectable && canSelect;
  const showRadio = props.selectable === true && selectable;
  const select = (key: string) => {
    if (!selectable) return;
    props.setSelected?.(key);
    props.action?.();
  };
  // Rows may be flat ({ id, term, ... }) or nested ({ id, cells: { term, ... } }).
  const cell = (row: Record<string, any>, key: string) => (row.cells && typeof row.cells === "object" ? row.cells[key] : row[key]);
  const align = (c: NonNullable<Props["columns"]>[number]) => c.align ?? (c.format && c.format !== "text" ? "end" : "start");
  return (
    <div className="ep2-table-wrap">
      <table className="ep2-table" role={selectable ? "grid" : undefined}>
        <thead>
          <tr>
            {showRadio ? <th aria-hidden="true" className="ep2-table-pick" /> : null}
            {(props.columns ?? []).map((c) => (
              <th key={c.key} data-align={align(c)}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const key = String(row[rowKey] ?? i);
            const isSel = selectable && props.selected === key;
            return (
              <tr
                key={key}
                data-selectable={selectable}
                aria-selected={selectable ? isSel : undefined}
                tabIndex={selectable ? 0 : undefined}
                onClick={() => select(key)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    select(key);
                  }
                }}
              >
                {showRadio ? (
                  <td className="ep2-table-pick">
                    <span className="ep2-check" data-mode="single" aria-hidden="true" />
                  </td>
                ) : null}
                {(props.columns ?? []).map((c) => (
                  <td key={c.key} data-align={align(c)}>
                    {formatCell(cell(row, c.key), c.format, props.currency)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Sales 1.0 and 1.1. */
export const OptionTableV10 = createComponentImplementation(OptionTableApi, ({ props }) => render({ props: props as Props }));
/** Sales 1.2: adds selectable and accepts { id, cells } rows. */
export const OptionTable = createComponentImplementation(OptionTableV12Api, ({ props }) => render({ props: props as Props }));
