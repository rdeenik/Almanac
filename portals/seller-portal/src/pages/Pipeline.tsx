import { useNavigate, useParams } from "react-router-dom";
import { useOpportunities, useQuotes, usePortal, type Opportunity, type QuoteItem } from "@purplestar/portal-kit";
import { useRowNav } from "../rows.js";

type Q = QuoteItem;
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** One quote chip with its status and proposal state: "prop ↗" opens it, "+prop" creates it. */
export function QuoteChip({ q }: { q: Q }) {
  const nav = useNavigate();
  const { openProposal, createProposal } = usePortal();
  return (
    <span className="sc-qchip">
      <a className="sc-chip" href={`/quote/${q.quoteId}`} onClick={(e) => { e.preventDefault(); nav(`/quote/${q.quoteId}`); }}>{q.quoteId} <span className="sc-dim">{q.status}</span></a>
      {q.proposalUrl
        ? <button type="button" className="sc-mini sc-mini--on" onClick={(e) => { e.stopPropagation(); openProposal(q.quoteId, q.proposalUrl); }}>proposal ↗</button>
        : <button type="button" className="sc-mini" onClick={(e) => { e.stopPropagation(); void createProposal(q.quoteId); }}>+ proposal</button>}
    </span>
  );
}

/** Dense opportunity table. Enter or click opens the opportunity. */
export function OppTable({ opps, cursorActive = true }: { opps: Opportunity[]; cursorActive?: boolean }) {
  const nav = useNavigate();
  const { newQuote } = usePortal();
  const open = (i: number) => { const o = opps[i]; if (o) nav(`/opp/${o.id}`); };
  const [cur, setCur] = useRowNav(opps.length, open, cursorActive);
  return (
    <table className="sc-table">
      <thead><tr><th>Opp</th><th>Account</th><th>Name</th><th>Stage</th><th>Quotes</th><th>Prop</th><th></th></tr></thead>
      <tbody>
        {opps.map((o, i) => {
          const props = o.quotes.filter((q) => q.proposalUrl).length;
          return (
            <tr key={o.id} className={cursorActive && i === cur ? "is-cursor" : ""} onMouseEnter={() => cursorActive && setCur(i)} onClick={() => nav(`/opp/${o.id}`)}>
              <td className="sc-mono">{o.id}</td><td>{o.account}</td><td className="sc-dim">{o.name}</td><td>{o.stage}</td>
              <td>{o.quotes.length ? o.quotes.map((q) => <QuoteChip key={q.quoteId} q={q} />) : <span className="sc-dim">-</span>}</td>
              <td>{props ? <span className="sc-flag">{props}</span> : <span className="sc-dim">-</span>}</td>
              <td><button type="button" className="sc-btn" onClick={(e) => { e.stopPropagation(); void newQuote(o.id); }}>New quote</button></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function OppDetail() {
  const { oppId } = useParams();
  const { data, error } = useOpportunities();
  const { newQuote } = usePortal();
  const nav = useNavigate();
  const o = data?.find((x) => x.id === oppId);
  return (
    <div className="sc-pad">
      <div className="sc-pagehead"><h1 className="sc-h1"><a className="sc-back" href="/pipeline" onClick={(e) => { e.preventDefault(); nav("/pipeline"); }}>Pipeline</a> <span className="sc-dim">/ {oppId}</span></h1></div>
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      {!o && data ? <p className="pk-muted">Opportunity not found.</p> : null}
      {o ? (
        <section className="sc-panel">
          <h2 className="sc-h2">{o.account} <span className="sc-dim">{o.name} · {o.stage}</span></h2>
          <p><button type="button" className="sc-btn" onClick={() => void newQuote(o.id)}>New quote</button></p>
          <table className="sc-table">
            <thead><tr><th>Quote</th><th>Status</th><th>Proposal</th></tr></thead>
            <tbody>
              {o.quotes.map((q) => (
                <tr key={q.quoteId} onClick={() => nav(`/quote/${q.quoteId}`)}>
                  <td className="sc-mono">{q.quoteId}</td><td>{q.status}</td><td><QuoteChip q={q} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {o.quotes.length === 0 ? <p className="pk-muted">No quotes yet.</p> : null}
        </section>
      ) : null}
    </div>
  );
}

export function Pipeline() {
  const { data, error } = useOpportunities();
  return (
    <div className="sc-pad">
      <div className="sc-pagehead"><h1 className="sc-h1">Pipeline</h1><span className="sc-dim">j/k move · Enter opens opportunity</span></div>
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      <section className="sc-panel"><OppTable opps={data ?? []} /></section>
    </div>
  );
}

export function Quotes() {
  const { data, error } = useQuotes();
  const nav = useNavigate();
  const rows = data ?? [];
  const [cur, setCur] = useRowNav(rows.length, (i) => { const r = rows[i]; if (r) nav(`/quote/${r.quoteId}`); });
  return (
    <div className="sc-pad">
      <div className="sc-pagehead"><h1 className="sc-h1">Quotes</h1><span className="sc-dim">j/k move · Enter opens</span></div>
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      <section className="sc-panel">
        <table className="sc-table">
          <thead><tr><th>Quote</th><th>Account</th><th>Opp</th><th>Status</th><th className="sc-r">Net</th><th>Proposal</th></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.quoteId} className={i === cur ? "is-cursor" : ""} onClick={() => { setCur(i); nav(`/quote/${r.quoteId}`); }}>
                <td className="sc-mono">{r.quoteId}</td><td>{r.account}</td><td className="sc-mono">{r.opportunityId}</td><td>{r.status}</td>
                <td className="sc-num sc-r">{usd(r.total)}</td><td><QuoteChip q={r} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && rows.length === 0 ? <p className="pk-muted">No quotes yet.</p> : null}
      </section>
    </div>
  );
}
