import { Link } from "react-router-dom";
import { usePortal, type Opportunity, type QuoteItem } from "@purplestar/portal-kit";

/** One quote: pill with status, then "Open proposal" once it exists, otherwise "Create proposal". */
export function QuoteLine({ q, showQuote = true }: { q: QuoteItem; showQuote?: boolean }) {
  const { openProposal, createProposal } = usePortal();
  return (
    <div className="pp-qline">
      {showQuote ? <Link className="pp-pill" to={`/quote/${q.quoteId}`}>{q.quoteId}<span className="pp-pill__s">{q.status}</span></Link> : null}
      {q.proposalUrl
        ? <button type="button" className="pp-qlink" onClick={() => openProposal(q.quoteId, q.proposalUrl)}>Open proposal ↗</button>
        : <button type="button" className="pp-qlink pp-qlink--quiet" onClick={() => void createProposal(q.quoteId)}>Create proposal</button>}
    </div>
  );
}

/** Opportunity-level badge: opens the proposal, or the detail page when there are several. */
export function ProposalBadge({ o }: { o: Opportunity }) {
  const { openProposal } = usePortal();
  const withP = o.quotes.filter((q) => q.proposalUrl);
  if (withP.length === 0) return null;
  return withP.length === 1
    ? <button type="button" className="pp-badge" onClick={() => openProposal(withP[0].quoteId, withP[0].proposalUrl)}>Proposal ready ↗</button>
    : <Link className="pp-badge" to={`/opportunities/${o.id}`}>{withP.length} proposals ready</Link>;
}

export function NewQuoteButton({ o }: { o: Opportunity }) {
  const { newQuote } = usePortal();
  return <button type="button" className="pp-btn pp-btn--small" onClick={() => void newQuote(o.id)}>New quote</button>;
}

export const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
