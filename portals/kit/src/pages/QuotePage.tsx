import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { createRenderer } from "@purplestar/a2ui-react";
import { usePortal } from "../context.js";
import { bff } from "../bff.js";
import { routeAction, safeOpenUrl } from "../actions.js";

const action = (name: string, surfaceId: string, context: Record<string, unknown>) =>
  ({ version: "1.0", action: { name, surfaceId, sourceComponentId: "portal", timestamp: new Date().toISOString(), context } });

/** Hosts the quote service's surface. The portal knows nothing about quote rules or prices; the shell passes the
 * back link and owns everything around it. The TCO comparison lives inside the quote surface (its TCO dialog). */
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
  const renderer = useMemo(() => createRenderer({
    theme: config.theme,
    onAction: async (a) => {
      setError(null);
      try {
        return await routeAction(a, (name, ctx) => actionRef.current(name, ctx));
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
      if (o.type === "proposal.created") {
        const url = String(o.url ?? "");
        setNotice(<>Proposal ready for {String(o.quoteId)}. {url ? <button type="button" className="pk-link-btn" onClick={() => { if (!safeOpenUrl(url)) setError("That link can't be opened."); }}>Open proposal ↗</button> : null}</>);
      }
    },
    onError: (e) => console.warn("A2UI renderer reported a problem", e),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [quoteId, config.theme, reloadKey]);

  useEffect(() => {
    setError(null);
    // Steps are 1-based in the URL and in the quote service (portal.openQuote step 3 = the Quote Builder).
    const context: Record<string, unknown> = { quoteId };
    if (step && /^[1-3]$/.test(step)) context.step = Number(step);
    bff.a2ui("sales.quote", action("quote.open", `quote-${quoteId}`, context))
      .then((r) => renderer.process(r), (e) => setError(e.message));
  }, [renderer, quoteId, step]);

  return (
    <section className="pk-quote">
      {backTo ? <Link className="pk-link" to={backTo}>{backLabel ?? "← Back"}</Link> : null}
      {notice ? <div className="pk-notice">{notice}</div> : null}
      {error ? <div className="pk-error" role="alert">{error}</div> : null}
      <renderer.Surface surfaceId={`quote-${quoteId}`} />
    </section>
  );
}
