import { createComponentImplementation } from "@a2ui/react";
import { PriceSummaryApi, PriceSummaryV12Api } from "../apis";
import { asArray, formatMoney } from "../format";

type Line = { label?: string; amount?: number; value?: string | number; kind?: string; tone?: "normal" | "muted" | "strong" };
type Props = {
  title?: string;
  currency?: string;
  lines?: unknown;
  total?: number;
  period?: string;
  note?: string;
  child?: string;
  emphasis?: "last" | "none";
};

function render({ props, buildChild }: { props: Props; buildChild: (id: string) => unknown }) {
  const currency = props.currency ?? "USD";
  const lines = asArray<Line>(props.lines);
  return (
    <section className="ep2-price" aria-label={props.title ?? "Price summary"}>
      {props.title ? <div className="ep2-price-title">{props.title}</div> : null}
      {lines.map((l, i) => {
        const strong = l.tone === "strong" || (props.emphasis === "last" && i === lines.length - 1);
        return (
          <div className="ep2-price-line" data-kind={l.kind ?? "charge"} data-tone={strong ? "strong" : (l.tone ?? "normal")} key={i}>
            <span className="ep2-muted">{l.label}</span>
            <span className="ep2-amt">
              {l.amount === undefined && l.value !== undefined ? (
                String(l.value)
              ) : (
                <>
                  {l.kind === "discount" && Number(l.amount) > 0 ? "-" : ""}
                  {formatMoney(Math.abs(Number(l.amount ?? 0)), currency)}
                </>
              )}
            </span>
          </div>
        );
      })}
      <div className="ep2-price-total">
        <span>Total</span>
        <span>
          <strong>{formatMoney(props.total, currency)}</strong>
          {props.period ? <span className="ep2-muted"> {props.period}</span> : null}
        </span>
      </div>
      {props.note ? <div className="ep2-muted" style={{ fontSize: ".8em" }}>{props.note}</div> : null}
      {props.child ? <div>{buildChild(props.child) as never}</div> : null}
    </section>
  );
}

/** Sales 1.0 and 1.1. */
export const PriceSummaryV10 = createComponentImplementation(PriceSummaryApi, ({ props, buildChild }) =>
  render({ props: props as Props, buildChild }),
);
/** Sales 1.2: adds emphasis and preformatted line values. */
export const PriceSummary = createComponentImplementation(PriceSummaryV12Api, ({ props, buildChild }) =>
  render({ props: props as Props, buildChild }),
);
