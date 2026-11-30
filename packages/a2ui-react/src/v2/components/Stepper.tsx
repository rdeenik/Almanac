import { createComponentImplementation } from "@a2ui/react";
import { StepperApi } from "../apis";

export const Stepper = createComponentImplementation(StepperApi, ({ props }) => {
  const current = Number(props.current ?? 0);
  const steps = props.steps ?? [];
  return (
    <ol className="ps2-stepper" aria-label="Progress" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {steps.map((step, i) => {
        const state = i < current ? "done" : i === current ? "current" : "upcoming";
        const clickable = state === "done" && typeof props.action === "function";
        return (
          <li key={step.id} style={{ flex: 1, minWidth: 0 }}>
            <button
              type="button"
              className="ps2-step"
              data-state={state}
              data-clickable={clickable}
              disabled={!clickable}
              aria-current={state === "current" ? "step" : undefined}
              onClick={() => clickable && props.action?.()}
            >
              <span className="ps2-step-dot" aria-hidden="true">{state === "done" ? "✓" : i + 1}</span>
              <span className="ps2-step-text">
                <span className="ps2-step-num">Step {i + 1}</span>
                <span className="ps2-step-label">{step.label}</span>
                {step.description ? <span className="ps2-step-desc">{step.description}</span> : null}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
});
