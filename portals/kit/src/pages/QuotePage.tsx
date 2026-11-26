import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams, Link } from "react-router-dom";
import { createRenderer } from "@everpure/a2ui-react";
import { usePortalConfig } from "../index.js";
import { bff } from "../bff.js";
import { routeAction } from "../actions.js";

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
  const [notice, setNotice] = useState<string | null>(null);

  const renderer = useMemo(() => createRenderer({
    theme: config.theme,
    onAction: async (a) => {
      setError(null);
      try {
        return await routeAction(a, (name, ctx) => {
          if (name === "portal.openQuote") navRef.current(`/quote/${encodeURIComponent(String(ctx.quoteId))}?step=${Number(ctx.step ?? 1)}`);
        });
      } catch (e) {
        setError((e as Error).message);
      }
    },
    onOutcome: (o) => { if (o.type === "quote.submitted") setNotice(`Quote ${o.quoteId} submitted for approval.`); },
    onError: (e) => console.warn("A2UI renderer reported a problem", e),
  }), [quoteId, config.theme]);

  useEffect(() => {
    setError(null);
    // Step in the URL is 1-based (portal.openQuote step 2 = term and options).
    const context: Record<string, unknown> = { quoteId };
    if (step) context.step = Math.max(0, Number(step) - 1);
    bff.a2ui("sales.quote", { version: "1.0", action: { name: "quote.open", surfaceId: `quote-${quoteId}`, sourceComponentId: "portal", timestamp: new Date().toISOString(), context } })
      .then((r) => renderer.process(r), (e) => setError(e.message));
  }, [renderer, quoteId, step]);

  return (
    <section className="quote-page">
      <p className="crumbs"><Link to="/">Opportunities</Link> / {quoteId}</p>
      {notice ? <div className="notice">{notice}</div> : null}
      {error ? <div className="notice notice-error" role="alert">{error}</div> : null}
      <renderer.Surface surfaceId={`quote-${quoteId}`} />
    </section>
  );
}
