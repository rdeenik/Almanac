import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { bff } from "../bff.js";

/**
 * Old in-portal proposal links (/proposal/:quoteId). The proposal is now the customer's own page in the proposal
 * portal: forward to the quote's proposal link if one exists, otherwise say how to create it.
 */
export function ProposalRedirect() {
  const { quoteId = "" } = useParams();
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    bff.quotes().then((qs) => {
      const url = qs.find((q) => q.quoteId === quoteId)?.proposalUrl;
      let ok = false;
      try { ok = !!url && ["https:", "http:"].includes(new URL(url).protocol); } catch { ok = false; }
      if (ok) window.location.replace(url!);
      else setMissing(true);
    }, () => setMissing(true));
  }, [quoteId]);
  return (
    <section className="pk-quote">
      {missing
        ? <p className="pk-muted">There's no proposal for {quoteId} yet. Create it from the quote: <Link to={`/quote/${encodeURIComponent(quoteId)}?step=3`}>Quote Builder</Link>, then Documents.</p>
        : <p className="pk-muted">Opening the proposal…</p>}
    </section>
  );
}
