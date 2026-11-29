import { z } from "zod";
import { createComponentImplementation } from "@a2ui/react";
import { CommonSchemas } from "@a2ui/web_core/v1_0";
import { formatValue } from "../format.js";

const Weight = z.number().optional();
const flex = (w?: number) => (w ? { flexGrow: w, flexBasis: 0 } : undefined);
const cls = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

export const StepperApi = { name: "Stepper", schema: z.object({ steps: CommonSchemas.DynamicStringList, current: CommonSchemas.DynamicNumber, weight: Weight }) };
export const Stepper = createComponentImplementation(StepperApi, ({ props }) => {
  const steps = (props.steps ?? []) as string[];
  const current = Number(props.current ?? 0);
  return (
    <ol className="ep-stepper" style={flex(props.weight)}>
      {steps.map((s, i) => (
        <li key={i} className={cls("ep-step", i < current && "ep-step-done", i === current && "ep-step-current")} aria-current={i === current ? "step" : undefined}>
          <span className="ep-step-index">{i + 1}</span>
          <span className="ep-step-label">{s}</span>
        </li>
      ))}
    </ol>
  );
});

export const ChoicePickerApi = {
  name: "ChoicePicker",
  schema: z.object({
    label: CommonSchemas.DynamicString.optional(),
    options: z.array(z.object({ label: CommonSchemas.DynamicString, value: z.string() })),
    value: CommonSchemas.DynamicStringList,
    multiple: z.boolean().optional(),
    action: CommonSchemas.Action.optional(),
    weight: Weight,
  }),
};
export const ChoicePicker = createComponentImplementation(ChoicePickerApi, ({ props }) => {
  const selected = new Set(((props.value ?? []) as string[]).map(String));
  const toggle = (v: string) => {
    let next: string[];
    if (props.multiple) next = selected.has(v) ? [...selected].filter((x) => x !== v) : [...selected, v];
    else next = [v];
    props.setValue(next);
    void props.action?.();
  };
  return (
    <fieldset className="ep-choices" style={flex(props.weight)}>
      {props.label ? <legend className="ep-field-label">{props.label}</legend> : null}
      <div className="ep-chips" role={props.multiple ? "group" : "radiogroup"}>
        {props.options.map((o) => (
          <button
            key={o.value}
            type="button"
            role={props.multiple ? "checkbox" : "radio"}
            aria-checked={selected.has(o.value)}
            className={cls("ep-chip", selected.has(o.value) && "ep-chip-on")}
            onClick={() => toggle(o.value)}
          >
            {props.multiple && selected.has(o.value) ? <span className="ep-chip-check" aria-hidden="true">✓</span> : null}
            {String(o.label)}
          </button>
        ))}
      </div>
    </fieldset>
  );
});

const Column = z.object({ key: z.string(), label: z.string(), format: z.enum(["text", "number", "currency", "percent", "tb", "months"]).optional(), align: z.enum(["start", "end"]).optional() });
const optionTableProps = {
  rows: CommonSchemas.DynamicValue,
  columns: z.array(Column),
  rowKey: z.string().optional(),
  current: CommonSchemas.DynamicString.optional(),
  selectable: z.boolean().optional(),
  action: CommonSchemas.Action.optional(),
  weight: Weight,
};
/** sales/v1 1.0 and 1.1. */
export const OptionTableApi = { name: "OptionTable", schema: z.object(optionTableProps) };
/** sales/v1 1.2 adds currentLabel: a short tag next to the first cell of the current row. */
export const OptionTableApi12 = { name: "OptionTable", schema: z.object({ ...optionTableProps, currentLabel: CommonSchemas.DynamicString.optional() }) };

type OptionTableProps = {
  rows?: unknown; columns: z.infer<typeof Column>[]; rowKey?: string; current?: unknown; currentLabel?: unknown; selectable?: boolean; weight?: number;
  setCurrent?: (v: string) => void; action?: () => unknown;
};
function OptionTableView({ props }: { props: OptionTableProps }) {
  const rows = (Array.isArray(props.rows) ? props.rows : []) as Record<string, unknown>[];
  const key = props.rowKey ?? "id";
  const current = props.current == null ? null : String(props.current);
  const select = (k: string) => {
    if (!props.selectable) return;
    props.setCurrent?.(k);
    void props.action?.();
  };
  const isNum = (f?: string) => f && f !== "text";
  const tag = props.currentLabel ? String(props.currentLabel) : "";
  return (
    <div className="ep-table-wrap" style={flex(props.weight)}>
      <table className={cls("ep-table", props.selectable && "ep-table-selectable")}>
        <thead>
          <tr>
            {props.selectable ? <th aria-label="Selected" /> : null}
            {props.columns.map((c) => <th key={c.key} className={(c.align ?? (isNum(c.format) ? "end" : "start")) === "end" ? "ep-num" : undefined}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const k = String(r[key] ?? i);
            const on = current === k;
            return (
              <tr key={k} className={cls(on && "ep-row-on")} onClick={() => select(k)} aria-selected={props.selectable ? on : undefined}>
                {props.selectable ? <td><span className={cls("ep-radio", on && "ep-radio-on")} /></td> : null}
                {props.columns.map((c, ci) => (
                  <td key={c.key} className={(c.align ?? (isNum(c.format) ? "end" : "start")) === "end" ? "ep-num" : undefined}>
                    {formatValue(r[c.key], c.format)}
                    {ci === 0 && on && tag ? <span className="ep-tag">{tag}</span> : null}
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
export const OptionTable = createComponentImplementation(OptionTableApi, ({ props }) => <OptionTableView props={props as OptionTableProps} />);
export const OptionTable12 = createComponentImplementation(OptionTableApi12, ({ props }) => <OptionTableView props={props as OptionTableProps} />);

export const PriceSummaryApi = { name: "PriceSummary", schema: z.object({ lines: CommonSchemas.DynamicValue, emphasis: CommonSchemas.DynamicString.optional(), note: CommonSchemas.DynamicString.optional(), weight: Weight }) };
export const PriceSummary = createComponentImplementation(PriceSummaryApi, ({ props }) => {
  const lines = (Array.isArray(props.lines) ? props.lines : []) as { key?: string; label: string; value: unknown; format?: string }[];
  return (
    <div className="ep-price" style={flex(props.weight)}>
      <dl>
        {lines.map((l, i) => (
          <div key={l.key ?? i} className={cls("ep-price-line", props.emphasis && l.key === props.emphasis && "ep-price-em")}>
            <dt>{l.label}</dt>
            <dd className="ep-num">{formatValue(l.value, l.format ?? "currency")}</dd>
          </div>
        ))}
      </dl>
      {props.note ? <p className="ep-text ep-text-caption">{props.note}</p> : null}
    </div>
  );
});

export const StatRowApi = { name: "StatRow", schema: z.object({ label: CommonSchemas.DynamicString, value: CommonSchemas.DynamicString, unit: CommonSchemas.DynamicString.optional(), weight: Weight }) };
export const StatRow = createComponentImplementation(StatRowApi, ({ props }) => (
  <div className="ep-stat" style={flex(props.weight)}>
    <span className="ep-stat-label">{props.label}</span>
    <span className="ep-stat-value ep-num">{String(props.value ?? "")}{props.unit ? <span className="ep-stat-unit"> {props.unit}</span> : null}</span>
  </div>
));

export const BadgeApi = { name: "Badge", schema: z.object({ label: CommonSchemas.DynamicString, tone: z.enum(["neutral", "info", "success", "warning"]).optional(), weight: Weight }) };
export const Badge = createComponentImplementation(BadgeApi, ({ props }) => (
  <span className={cls("ep-badge", `ep-badge-${props.tone ?? "neutral"}`)} style={flex(props.weight)}>{String(props.label ?? "")}</span>
));

export const SALES_COMPONENTS_1_0 = [Stepper, ChoicePicker, OptionTable, PriceSummary];
export const SALES_COMPONENTS_1_1 = [...SALES_COMPONENTS_1_0, StatRow];
export const SALES_COMPONENTS_1_2 = [Stepper, ChoicePicker, OptionTable12, PriceSummary, StatRow, Badge];
