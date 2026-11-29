import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams, Link } from "react-router-dom";
import { createRenderer } from "@everpure/a2ui-react";
import { usePortalConfig } from "../index.js";
import { bff } from "../bff.js";
import { routeAction } from "../actions.js";

const action = (name: string, surfaceId: string, context: Record<string, unknown>) =>
  ({ version: "1.0", action: { name, surfaceId, sourceComponentId: "portal", timestamp: new Date().toISOString(), context } });

export function QuotePage() {
  const { quoteId = "" } = useParams();
  const [params] = useSearchParams();
  const step = params.get("step");
  const config = usePortalConfig();
  const navigate = useNavigate();
  // navigate changes identity on every route change; keep the renderer (and its surfaces) stable.
  const navRef = useRef(navigate);
  navRef.current = navigate;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ReactNode>(null);
  const [tco, setTco] = useState(false);

  // The TCO comparison is a separate service's surface. This app places it under the quote and refreshes it after
  // every quote change, because the comparison uses the quote's capacity and price.
  const refreshTco = useRef<() => void>(() => undefined);
  const renderer = useMemo(() => createRenderer({
    theme: config.theme,
    onAction: async (a) => {
      setError(null);
      try {
        const r = await routeAction(a, (name, ctx) => {
          if (name === "portal.openQuote") navRef.current(`/quote/${encodeURIComponent(String(ctx.quoteId))}?step=${Number(ctx.step ?? 1)}`);
          else if (name === "portal.openOpportunities") navRef.current("/");
        });
        if (a.name.startsWith("quote.")) setTimeout(() => refreshTco.current(), 0);
        return r;
      } catch (e) {
        setError((e as Error).message);
      }
    },
    onOutcome: (o) => {
      if (o.type === "quote.submitted") setNotice(`Quote ${o.quoteId} submitted for approval.`);
      if (o.type === "proposal.created") setNotice(<>Proposal ready for {String(o.quoteId)}. <Link to={`/proposal/${encodeURIComponent(String(o.quoteId))}`}>Open proposal</Link></>);
    },
    onError: (e) => console.warn("A2UI renderer reported a problem", e),
  }), [quoteId, config.theme]);

  refreshTco.current = useCallback(() => {
    bff.a2ui("sales.tco", action("tco.open", `tco-${quoteId}`, { quoteId }))
      .then((r) => { renderer.process(r); setTco(true); }, () => setTco(false)); // No TCO access: the section stays hidden.
  }, [renderer, quoteId]);

  useEffect(() => {
    setError(null);
    // Step in the URL is 1-based (portal.openQuote step 3 = the Quote Builder).
    const context: Record<string, unknown> = { quoteId };
    if (step) context.step = Math.max(0, Number(step) - 1);
    bff.a2ui("sales.quote", action("quote.open", `quote-${quoteId}`, context))
      .then((r) => { renderer.process(r); refreshTco.current(); }, (e) => setError(e.message));
  }, [renderer, quoteId, step]);

  return (
    <section className="quote-page">
      {notice ? <div className="notice">{notice}</div> : null}
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      <renderer.Surface surfaceId={`quote-${quoteId}`} />
      {tco ? <div className="tco-section"><renderer.Surface surfaceId={`tco-${quoteId}`} /></div> : null}
    </section>
  );
}
