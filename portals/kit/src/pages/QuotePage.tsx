import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { createRenderer } from "@everpure/a2ui-react";
import { usePortal } from "../context.js";
import { bff } from "../bff.js";
import { routeAction } from "../actions.js";

const action = (name: string, surfaceId: string, context: Record<string, unknown>) =>
  ({ version: "1.0", action: { name, surfaceId, sourceComponentId: "portal", timestamp: new Date().toISOString(), context } });

/** Hosts the quote service's surface. The portal knows nothing about quote rules or prices; the shell passes the
 * back link and owns everything around it. */
export function QuotePage({ backTo, backLabel }: { backTo?: string; backLabel?: string }) {
  const { quoteId = "" } = useParams();
  const [params] = useSearchParams();
  const step = params.get("step");
  const { config, onPortalAction, reloadKey, reload } = usePortal();
  const actionRef = useRef(onPortalAction);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  actionRef.current = onPortalAction;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ReactNode>(null);
  const [tco, setTco] = useState(false);

  // The TCO comparison is a separate service's surface, placed under the quote and refreshed after quote changes.
  const refreshTco = useRef<() => void>(() => undefined);
  const renderer = useMemo(() => createRenderer({
    theme: config.theme,
    onAction: async (a) => {
      setError(null);
      try {
        const r = await routeAction(a, (name, ctx) => actionRef.current(name, ctx));
        if (a.name.startsWith("quote.")) setTimeout(() => refreshTco.current(), 0);
        return r;
      } catch (e) {
        setError((e as Error).message);
      }
    },
    onOutcome: (o) => {
      if (o.type === "quote.submitted") {
        setNotice(`Quote ${o.quoteId} submitted for approval.`);
        reload();
        // The demo approves automatically after 2 seconds: reload the quote a little later to show it.
        setTimeout(() => reloadRef.current(), 2500);
      }
      if (o.type === "proposal.created") { setNotice(<>Proposal ready for {String(o.quoteId)}. <Link to={`/proposal/${encodeURIComponent(String(o.quoteId))}`}>Open proposal</Link></>); reload(); }
    },
    onError: (e) => console.warn("A2UI renderer reported a problem", e),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [quoteId, config.theme, reloadKey]);

  refreshTco.current = useCallback(() => {
    bff.a2ui("sales.tco", action("tco.open", `tco-${quoteId}`, { quoteId }))
      .then((r) => { renderer.process(r); setTco(true); }, () => setTco(false)); // No TCO access: the section stays hidden.
  }, [renderer, quoteId]);

  useEffect(() => {
    setError(null);
    // Steps are 1-based in the URL and in the quote service (portal.openQuote step 3 = the Quote Builder).
    const context: Record<string, unknown> = { quoteId };
    if (step && /^[1-3]$/.test(step)) context.step = Number(step);
    bff.a2ui("sales.quote", action("quote.open", `quote-${quoteId}`, context))
      .then((r) => { renderer.process(r); refreshTco.current(); }, (e) => setError(e.message));
  }, [renderer, quoteId, step]);

  return (
    <section className="pk-quote">
      {backTo ? <Link className="pk-link" to={backTo}>{backLabel ?? "← Back"}</Link> : null}
      {notice ? <div className="pk-notice">{notice}</div> : null}
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      <renderer.Surface surfaceId={`quote-${quoteId}`} />
      {tco ? <div className="pk-tco"><renderer.Surface surfaceId={`tco-${quoteId}`} /></div> : null}
    </section>
  );
}
