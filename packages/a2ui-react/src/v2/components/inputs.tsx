import { useId, type CSSProperties } from "react";
import { createComponentImplementation } from "@a2ui/react";
import { SalesSliderApi, FieldApi, SalesCheckBoxApi } from "../apis";
import { fmtNum } from "./shared";

// Failing @checks messages. The binder sets aria-invalid on the accessibilityRef
// element and points its aria-describedby at this element while errors exist.
function CheckErrors({ errors, errorsRef }: { errors?: string[]; errorsRef?: (el: Element | null) => void }) {
  if (!errors?.length) return null;
  return (
    <div className="ep2-check-errors" ref={errorsRef as never} role="alert">
      {errors.join(" ")}
    </div>
  );
}

// Every input writes the bound value first and dispatches its action after, so
// action context paths read the new value.

export const Slider = createComponentImplementation(SalesSliderApi, ({ props, accessibilityRef, validationErrorsRef }) => {
  const id = useId();
  const min = Number(props.min ?? 0);
  const max = Number(props.max ?? 100);
  const step = props.step ?? (props.steps ? (max - min) / props.steps : 1);
  const v = Number(props.value ?? min);
  const pct = max > min ? ((v - min) / (max - min)) * 100 : 0;
  const disabled = !!props.disabled;
  const set = (n: number) => {
    if (Number.isFinite(n)) props.setValue?.(Math.min(max, Math.max(min, n)));
  };
  const done = () => props.action?.();
  const unit = props.unit ? ` ${props.unit}` : "";
  return (
    <div className="ep2-slider">
      {props.label ? (
        <label className="ep2-label" htmlFor={id}>
          {props.label}
        </label>
      ) : null}
      <div className="ep2-slider-row">
        <div className="ep2-slider-track">
          <output className="ep2-slider-bubble" htmlFor={id} style={{ left: `${pct}%` }}>
            {fmtNum(v)}
            {unit}
          </output>
          <input
            id={id}
            ref={accessibilityRef as never}
            type="range"
            className="ep2-range"
            min={min}
            max={max}
            step={step}
            value={v}
            disabled={disabled}
            aria-label={props.label ? undefined : "Value"}
            style={{ "--ep-fill": `${pct}%` } as CSSProperties}
            onChange={(e) => set(Number(e.target.value))}
            onPointerUp={done}
            onKeyUp={done}
          />
          <div className="ep2-slider-ends">
            <span>{fmtNum(min)}</span>
            <span>
              {fmtNum(max)}
              {unit}
            </span>
          </div>
        </div>
        {props.showInput ? (
          <span className="ep2-numin">
            <input
              type="number"
              min={min}
              max={max}
              step={step}
              value={v}
              disabled={disabled}
              aria-label={`${props.label ?? "Value"} exact`}
              onChange={(e) => set(Number(e.target.value))}
              onBlur={done}
              onKeyDown={(e) => {
                if (e.key === "Enter") done();
              }}
            />
            {props.unit ? <span>{props.unit}</span> : null}
          </span>
        ) : null}
      </div>
      <CheckErrors errors={props.validationErrors} errorsRef={validationErrorsRef} />
    </div>
  );
});

export const Field = createComponentImplementation(FieldApi, ({ props }) => {
  const type = props.type ?? "text";
  const done = () => props.action?.();
  const value = props.value;
  return (
    <label className="ep2-field">
      {props.label ? <span className="ep2-label">{props.label}</span> : null}
      <span className="ep2-field-box" data-disabled={!!props.disabled}>
        <input
          type={type}
          value={value === null || value === undefined ? "" : String(value)}
          placeholder={props.placeholder}
          disabled={!!props.disabled}
          onChange={(e) =>
            props.setValue?.(type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)
          }
          onBlur={done}
          onKeyDown={(e) => {
            if (e.key === "Enter") done();
          }}
        />
        {props.suffix ? <span className="ep2-field-suffix">{props.suffix}</span> : null}
      </span>
    </label>
  );
});

export const CheckBox = createComponentImplementation(SalesCheckBoxApi, ({ props, accessibilityRef, validationErrorsRef }) => (
  <div className="ep2-cbx-wrap">
  <label className="ep2-cbx" data-disabled={!!props.disabled}>
    <input
      ref={accessibilityRef as never}
      type="checkbox"
      checked={!!props.value}
      disabled={!!props.disabled}
      onChange={(e) => {
        props.setValue?.(e.target.checked);
        props.action?.();
      }}
    />
    <span>{props.label}</span>
  </label>
  <CheckErrors errors={props.validationErrors} errorsRef={validationErrorsRef} />
  </div>
));
