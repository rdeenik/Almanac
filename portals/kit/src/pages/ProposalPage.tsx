import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { createRenderer } from "@everpure/a2ui-react";
import { bff } from "../bff.js";

/** The customer-facing proposal, always in the proposal theme whatever the portal's own theme. */
export function ProposalPage() {
  const { quoteId = "" } = useParams();
  const [error, setError] = useState<string | null>(null);
  const renderer = useMemo(() => createRenderer({ theme: "proposal", onError: (e) => console.warn("A2UI renderer reported a problem", e) }), [quoteId]);
  useEffect(() => {
    bff.a2ui("sales.proposal", { version: "1.0", action: { name: "proposal.open", surfaceId: `proposal-${quoteId}`, sourceComponentId: "portal", timestamp: new Date().toISOString(), context: { quoteId } } })
      .then((r) => renderer.process(r), (e) => setError(e.message));
  }, [renderer, quoteId]);
  return (
    <section className="proposal-page">
      <p className="crumbs"><Link to={`/quote/${encodeURIComponent(quoteId)}?step=3`}>Back to quote {quoteId}</Link> · This is the page your customer sees.</p>
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      <div className="proposal-sheet">
        <renderer.Surface surfaceId={`proposal-${quoteId}`} />
        <renderer.Surface surfaceId={`tco-${quoteId}`} />
      </div>
    </section>
  );
}
