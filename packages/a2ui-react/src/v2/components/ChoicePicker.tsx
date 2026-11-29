import { createComponentImplementation } from "@a2ui/react";
import { SalesChoicePickerApi, SalesChoicePickerV12Api } from "../apis";

type Props = {
  label?: string;
  mode?: "single" | "multiple";
  display?: "cards" | "chips" | "select";
  disabled?: boolean;
  options?: Array<{ value: string; label: string; description?: string; badge?: string; disabled?: boolean }>;
  value?: unknown;
  setValue?: (v: string[]) => void;
  action?: () => void;
};

function render({ props }: { props: Props }) {
  const mode = props.mode ?? "single";
  const display = props.display ?? "cards";
  const allDisabled = !!props.disabled;
  const selected: string[] = Array.isArray(props.value) ? props.value.map(String) : [];
  const options = props.options ?? [];
  // Write the bound value first, then dispatch, so action context paths see the new value.
  const commit = (next: string[]) => {
    props.setValue?.(next);
    props.action?.();
  };
  const toggle = (value: string) => {
    if (allDisabled) return;
    if (mode === "multiple") commit(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);
    else commit([value]);
  };

  if (display === "select" && mode === "single") {
    return (
      <label className="ep2-choice">
        {props.label ? <span className="ep2-choice-label">{props.label}</span> : null}
        <select
          className="ep2-select"
          disabled={allDisabled}
          value={selected[0] ?? ""}
          onChange={(e) => toggle(e.target.value)}
        >
          {selected.length === 0 ? <option value="" disabled /> : null}
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (display === "chips") {
    return (
      <div className="ep2-choice" role={mode === "single" ? "radiogroup" : "group"} aria-label={props.label ?? undefined}>
        {props.label ? <div className="ep2-choice-label">{props.label}</div> : null}
        <div className="ep2-chips">
          {options.map((o) => {
            const on = selected.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                className="ep2-chip"
                role={mode === "single" ? "radio" : "checkbox"}
                aria-checked={on}
                disabled={allDisabled || o.disabled}
                onClick={() => toggle(o.value)}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="ep2-choice" role={mode === "single" ? "radiogroup" : "group"} aria-label={props.label ?? undefined}>
      {props.label ? <div className="ep2-choice-label">{props.label}</div> : null}
      <div className="ep2-choice-grid">
        {options.map((opt) => {
          const checked = selected.includes(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              role={mode === "single" ? "radio" : "checkbox"}
              aria-checked={checked}
              disabled={allDisabled || opt.disabled}
              className="ep2-choice-opt"
              onClick={() => toggle(opt.value)}
            >
              <span className="ep2-choice-title">
                <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span className="ep2-check" data-mode={mode} />
                  {opt.label}
                </span>
                {opt.badge ? <span className="ep2-badge">{opt.badge}</span> : null}
              </span>
              {opt.description ? <span className="ep2-muted" style={{ fontSize: ".86em" }}>{opt.description}</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Sales 1.0 and 1.1: cards only. */
export const ChoicePickerV10 = createComponentImplementation(SalesChoicePickerApi, ({ props }) => render({ props: props as Props }));
/** Sales 1.2: adds display (cards, chips, select) and disabled. */
export const ChoicePicker = createComponentImplementation(SalesChoicePickerV12Api, ({ props }) => render({ props: props as Props }));
