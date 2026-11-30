import { Link, useParams } from "react-router-dom";
import { QuotePage, useOpportunities, useQuotes } from "@purplestar/portal-kit";
import { NewQuoteButton, ProposalBadge, QuoteLine, usd } from "./parts.js";

export function OpportunitiesPage() {
  const { data, error } = useOpportunities();
  return (
    <div className="pp-wrap pp-page">
      <p className="pp-kicker">Sell</p>
      <h1 className="pp-h1">Your opportunities</h1>
      <p className="pp-lede">Create a quote on any opportunity, or ask the Quote assistant to size one for you.</p>
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      {!data && !error ? <p className="pk-muted">Loading opportunities…</p> : null}
      <div className="pp-opps">
        {data?.map((o) => (
          <article key={o.id} className="pp-opp">
            <header>
              <span className="pp-tag">{o.stage}</span>
              <span className="pp-opp__id">{o.id}</span>
            </header>
            <h2><Link to={`/opportunities/${o.id}`} className="pp-h2link">{o.account}</Link></h2>
            <p>{o.name}</p>
            <ProposalBadge o={o} />
            <div className="pp-opp__quotes pp-opp__quotes--col">
              {o.quotes.length ? o.quotes.map((q) => <QuoteLine key={q.quoteId} q={q} />) : <span className="pk-muted">No quote yet</span>}
            </div>
            <div className="pp-opp__actions"><NewQuoteButton o={o} /><Link className="pp-more" to={`/opportunities/${o.id}`}>Details</Link></div>
          </article>
        ))}
      </div>
    </div>
  );
}

export function OpportunityDetail() {
  const { oppId } = useParams();
  const { data, error } = useOpportunities();
  const o = data?.find((x) => x.id === oppId);
  return (
    <div className="pp-wrap pp-page">
      <Link className="pp-more" to="/opportunities">← All opportunities</Link>
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      {!o && data ? <p className="pk-muted">Opportunity not found.</p> : null}
      {o ? (
        <>
          <p className="pp-kicker" data-gap="top">{o.id} · {o.stage}</p>
          <h1 className="pp-h1">{o.account}</h1>
          <p className="pp-lede">{o.name}</p>
          <div className="pp-opp__actions"><NewQuoteButton o={o} /><ProposalBadge o={o} /></div>
          <h2 className="pp-h2 pp-h2--section">Quotes</h2>
          {o.quotes.length === 0 ? <p className="pk-muted">No quotes yet. Create the first one.</p> : (
            <table className="pp-table">
              <thead><tr><th>Quote</th><th>Status</th><th>Proposal</th></tr></thead>
              <tbody>
                {o.quotes.map((q) => (
                  <tr key={q.quoteId}>
                    <td><Link className="pp-linkq" to={`/quote/${q.quoteId}`}>{q.quoteId}</Link></td>
                    <td><span className="pp-tag">{q.status}</span></td>
                    <td><QuoteLine q={q} showQuote={false} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      ) : null}
    </div>
  );
}

export function QuotesPage() {
  const { data, error } = useQuotes();
  return (
    <div className="pp-wrap pp-page">
      <p className="pp-kicker">Sell</p>
      <h1 className="pp-h1">Quotes</h1>
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      <table className="pp-table">
        <thead><tr><th>Quote</th><th>Opportunity</th><th>Account</th><th>Status</th><th className="pp-num">Amount</th><th>Updated</th><th>Proposal</th></tr></thead>
        <tbody>
          {(data ?? []).map((r) => (
            <tr key={r.quoteId}>
              <td><Link className="pp-linkq" to={`/quote/${r.quoteId}`}>{r.quoteId}</Link></td>
              <td><Link to={`/opportunities/${r.opportunityId}`}>{r.opportunityId}</Link></td><td>{r.account}</td>
              <td><span className="pp-tag">{r.status}</span></td><td className="pp-num">{usd(r.total)}</td>
              <td className="pk-muted">{r.updatedAt ? new Date(r.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}</td>
              <td><QuoteLine q={r} showQuote={false} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {data && data.length === 0 ? <p className="pk-muted">No quotes yet. Create one from an opportunity.</p> : null}
    </div>
  );
}

export function QuoteRoute() {
  return (
    <div className="pp-wrap pp-page pp-page--quote">
      <QuotePage backTo="/opportunities" backLabel="← Back to opportunities" />
    </div>
  );
}
