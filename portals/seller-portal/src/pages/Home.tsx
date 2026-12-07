import { useNavigate } from "react-router-dom";
import { useOpportunities, useQuotes } from "@purplestar/portal-kit";
import { OppTable } from "./Pipeline.js";
import { useRowNav } from "../rows.js";
import { DEMO_METRICS } from "../demo.js";

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(n);

/** KPI and stage figures are illustrative portal demo data (labelled). Quotes and their statuses come from the quote
 * service; "needs attention" lists drafts and opportunities without a quote. */
export function Home() {
  const m = DEMO_METRICS;
  const { data: opps, error } = useOpportunities();
  const { data: quotes } = useQuotes();
  const nav = useNavigate();
  const drafts = (quotes ?? []).filter((q) => q.status === "draft");
  const pending = (quotes ?? []).filter((q) => q.status === "pending").length;
  const attention = [
    ...drafts.filter((q) => opps?.some((o) => o.id === q.opportunityId)).slice(0, 5).map((q) => { const o = opps?.find((x) => x.id === q.opportunityId); return { id: q.quoteId, quoteId: q.quoteId as string | undefined, priority: "medium", title: `${q.quoteId} is still a draft`, detail: `${o?.account ?? q.opportunityId}${o ? `, ${o.stage}` : ""}. Review and submit it.` }; }),
    ...(opps ?? []).filter((o) => o.quotes.length === 0).map((o) => ({ id: o.id, quoteId: undefined, priority: "low", title: `${o.account} has no quote yet`, detail: `${o.name}. Stage: ${o.stage}.` })),
  ];
  const [ai, setAi] = useRowNav(attention.length, (i) => { const a = attention[i]; if (a) nav(a.quoteId ? `/quote/${a.quoteId}` : "/pipeline"); });

  const maxStage = Math.max(...m.stages.map((s) => s.value));
  return (
    <div className="sc-pad">
      <div className="sc-pagehead">
        <h1 className="sc-h1">Home <span className="sc-dim">/ {m.period}</span></h1>
        <span className="sc-illus" title={m.label}>Illustrative data</span>
      </div>

      <section className="sc-kpis" aria-label="Key metrics">
        <div className="sc-kpi sc-kpi--wide sc-kpi--hero">
          <span className="sc-kpi__l">Quota attainment</span>
          <span className="sc-kpi__v">{m.quota.attainmentPct}%</span>
          <div className="sc-bar" role="progressbar" aria-valuenow={m.quota.attainmentPct} aria-valuemin={0} aria-valuemax={100} aria-label="Quota attainment"><i style={{ width: `${Math.min(100, m.quota.attainmentPct)}%` }} /></div>
          <span className="sc-kpi__s">{money(m.quota.closed)} of {money(m.quota.target)} · {money(m.quota.gap)} to go · {m.quota.daysLeft}d left</span>
        </div>
        <div className="sc-kpi"><span className="sc-kpi__l">Pipeline</span><span className="sc-kpi__v">{money(m.pipeline.total)}</span><span className="sc-kpi__s">{m.pipeline.coverageX}x coverage of gap</span></div>
        <div className="sc-kpi"><span className="sc-kpi__l">Open deals</span><span className="sc-kpi__v">{m.deals.open}</span><span className="sc-kpi__s">avg {money(m.deals.avgSize)}</span></div>
        <div className="sc-kpi"><span className="sc-kpi__l">Win rate</span><span className="sc-kpi__v">{m.deals.winRatePct}%</span><span className="sc-kpi__s">trailing 4 quarters</span></div>
        <div className="sc-kpi"><span className="sc-kpi__l">Quotes pending</span><span className="sc-kpi__v">{pending}</span><span className="sc-kpi__s">{drafts.length} draft · {quotes?.length ?? 0} total</span></div>
      </section>

      <div className="sc-grid">
        <section className="sc-panel" aria-labelledby="att">
          <h2 id="att" className="sc-h2">Needs attention <span className="sc-dim">{attention.length}</span></h2>
          <table className="sc-table">
            <thead><tr><th>Priority</th><th>Item</th><th>Detail</th></tr></thead>
            <tbody>
              {attention.map((a, idx) => (
                <tr key={a.id} className={idx === ai ? "is-cursor" : ""} onClick={() => { setAi(idx); nav(a.quoteId ? `/quote/${a.quoteId}` : "/pipeline"); }} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") nav(a.quoteId ? `/quote/${a.quoteId}` : "/pipeline"); }}>
                  <td><span className={`sc-pri sc-pri--${a.priority}`}>{a.priority}</span></td>
                  <td>{a.title}</td><td className="sc-dim">{a.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="sc-panel" aria-labelledby="stg">
          <h2 id="stg" className="sc-h2">Pipeline by stage</h2>
          <ul className="sc-stages">
            {m.stages.map((s) => (
              <li key={s.stage}>
                <span>{s.stage}</span><span className="sc-dim">{s.count}</span>
                <div className="sc-bar sc-bar--thin" aria-hidden="true"><i style={{ width: `${(s.value / maxStage) * 100}%` }} /></div>
                <span className="sc-num">{money(s.value)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="sc-panel" aria-labelledby="opp">
        <h2 id="opp" className="sc-h2">Opportunities</h2>
        {error ? <div className="pk-error" role="alert">{error}</div> : null}
        <OppTable opps={opps ?? []} cursorActive={false} />
      </section>
    </div>
  );
}
