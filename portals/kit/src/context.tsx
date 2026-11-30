import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { bff, type Opportunity, type QuoteItem, type Session } from "./bff.js";
import { safeOpenUrl } from "./actions.js";
import type { PortalConfig } from "./config.js";

interface PortalCtx {
  config: PortalConfig;
  session: Session | null;
  sessionError: string | null;
  /** Bumped by "Reset demo" and by quote.created, so lists and quote hosts reload. */
  reloadKey: number;
  reload(): void;
  toast: string;
  say(text: string): void;
  resetDemo(): Promise<void>;
  /** Creates an empty draft on an opportunity through the quote service and opens it on the Catalog step. */
  newQuote(opportunityId: string): Promise<void>;
  /** Asks the proposal service to create the proposal for a quote. */
  createProposal(quoteId: string): Promise<void>;
  /** Opens a proposal link (the proposal portal) in a new tab. */
  openProposal(quoteId: string, url: string | null): void;
  /** What portal.* actions mean in this portal. */
  onPortalAction(name: string, context: Record<string, unknown>): void;
}
const Ctx = createContext<PortalCtx | null>(null);
export const usePortal = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePortal must be used inside <PortalProvider>");
  return v;
};
/** Back-compat for kit components. */
export const usePortalConfig = () => usePortal().config;

/** Sits inside the Router. Owns the portal-handled outcomes and actions (portal.*) and the demo helpers. */
export function PortalProvider({ config, children }: { config: PortalConfig; children: ReactNode }) {
  const nav = useNavigate();
  const navRef = useRef(nav);
  navRef.current = nav;
  const [session, setSession] = useState<Session | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { bff.session().then(setSession, (e: Error) => setSessionError(e.message)); }, []);
  useEffect(() => {
    const onCreated = () => setReloadKey((k) => k + 1);
    window.addEventListener("ep:quote-created", onCreated);
    return () => window.removeEventListener("ep:quote-created", onCreated);
  }, []);

  const say = useCallback((t: string) => { setToast(t); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 2800); }, []);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const openProposal = useCallback((quoteId: string, url: string | null) => {
    if (url && safeOpenUrl(url)) return;
    say(`There's no proposal for ${quoteId} yet.`);
  }, [say]);
  const onPortalAction = useCallback((name: string, ctx: Record<string, unknown>) => {
    if (name === "portal.openQuote") navRef.current(`/quote/${encodeURIComponent(String(ctx.quoteId))}${ctx.step ? `?step=${Number(ctx.step)}` : ""}`);
    else if (name === "portal.openOpportunities") navRef.current(config.routes.opportunities);
    else if (name === "portal.openOpportunity") navRef.current(config.routes.opportunity(String(ctx.opportunityId ?? "")));
    else if (name === "portal.openUrl") { if (!safeOpenUrl(ctx.url)) say("That link can't be opened."); }
  }, [config, say]);
  const value: PortalCtx = {
    config, session, sessionError, reloadKey, reload, toast, say, openProposal, onPortalAction,
    async resetDemo() {
      try { await bff.reset(); reload(); say("Demo reset"); } catch (e) { say((e as Error).message); }
    },
    async newQuote(opportunityId) {
      try {
        const r = await bff.createQuote(opportunityId);
        reload();
        navRef.current(`/quote/${encodeURIComponent(r.quote.id)}?step=1`);
      } catch (e) { say((e as Error).message); }
    },
    async createProposal(quoteId) {
      try {
        await bff.a2ui("sales.proposal", { version: "1.0", action: { name: "proposal.create", surfaceId: `quote-${quoteId}`, sourceComponentId: "portal", timestamp: new Date().toISOString(), context: { quoteId } } });
        reload();
        say(`Proposal ready for ${quoteId}. Use Open proposal ↗ to view it.`);
      } catch (e) { say((e as Error).message); }
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Polls while the tab is visible. Data comes from services through the BFF, never computed here. */
function usePolled<T>(load: () => Promise<T>, ms: number) {
  const { reloadKey } = usePortal();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    let alive = true;
    const run = (initial = false) => {
      if (!initial && document.visibilityState === "hidden") return;
      loadRef.current().then((d) => { if (alive) { setData(d); setError(null); } }, (e: Error) => { if (alive) setError(e.message); });
    };
    run(true);
    const t = setInterval(() => run(), ms);
    return () => { alive = false; clearInterval(t); };
  }, [reloadKey, tick, ms]);
  return { data, error, refresh: () => setTick((t) => t + 1) };
}
export const useOpportunities = (ms = 5000) => usePolled<Opportunity[]>(bff.opportunities, ms);
export const useQuotes = (ms = 5000) => usePolled<QuoteItem[]>(bff.quotes, ms);
