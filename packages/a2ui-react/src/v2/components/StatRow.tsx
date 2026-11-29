import { createComponentImplementation } from "@a2ui/react";
import { StatRowApi } from "../apis";
import { asArray } from "../format";

type Stat = { label?: string; value?: string | number; delta?: string; trend?: "up" | "down" | "flat" };

export const StatRow = createComponentImplementation(StatRowApi, ({ props }) => (
  <div className="ep2-stats">
    {asArray<Stat>(props.stats).map((s, i) => (
      <div className="ep2-stat" key={i}>
        <span className="ep2-stat-label">{s.label}</span>
        <span className="ep2-stat-value">{s.value}</span>
        {s.delta ? (
          <span className="ep2-delta" data-trend={s.trend ?? "flat"}>
            {s.trend === "up" ? "▲ " : s.trend === "down" ? "▼ " : ""}
            {s.delta}
          </span>
        ) : null}
      </div>
    ))}
  </div>
));
