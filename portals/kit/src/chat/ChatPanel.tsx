import { useMemo, useRef, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { createRenderer } from "@everpure/a2ui-react";
import type { A2uiResponse } from "@everpure/contracts";
import { usePortalConfig } from "../index.js";
import { bff } from "../bff.js";
import { routeAction } from "../actions.js";

type Entry = { id: number; kind: "user"; text: string } | { id: number; kind: "agent"; surfaceId: string } | { id: number; kind: "error"; text: string };

type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, "id"> : never) : never;

const newSurfaces = (res: A2uiResponse | void) =>
  (res?.messages ?? []).flatMap((m) => ("createSurface" in m ? [(m as { createSurface: { surfaceId: string } }).createSurface.surfaceId] : []));

const SUGGESTIONS = ["Size 350 TB for VMware, 3 years", "Size 1 PB for AI, 60 months", "Compare terms for 500 TB"];

/** Chat with the sales agent. Replies are A2UI surfaces drawn with the same catalog components as the quote flow. */
export function ChatPanel() {
  const config = usePortalConfig();
  const navigate = useNavigate();
  // navigate changes identity on every route change; keep the renderer (and its surfaces) stable.
  const navRef = useRef(navigate);
  navRef.current = navigate;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const logRef = useRef<HTMLDivElement>(null);
  const push = (e: NewEntry) => setEntries((xs) => [...xs, { ...e, id: nextId.current++ } as Entry]);

  const renderer = useMemo(() => createRenderer({
    theme: config.theme,
    onAction: async (a) => {
      try {
        const res = await routeAction(a, (name, ctx) => {
          if (name === "portal.openQuote") navRef.current(`/quote/${encodeURIComponent(String(ctx.quoteId))}?step=${Number(ctx.step ?? 3)}`);
          else if (name === "portal.openOpportunities") navRef.current("/");
        });
        // A reply in a new surface is a new agent message; earlier messages stay as they are.
        for (const id of newSurfaces(res)) push({ kind: "agent", surfaceId: id });
        return res;
      } catch (e) {
        push({ kind: "error", text: (e as Error).message });
      }
    },
    // Let the opportunity list pick up quotes created from chat.
    onOutcome: (o) => { if (o.type === "quote.created") window.dispatchEvent(new CustomEvent("ep:quote-created", { detail: o })); },
    onError: (e) => console.warn("A2UI renderer reported a problem", e),
  }), [config.theme]);

  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [entries]);

  async function send(message: string) {
    const t = message.trim();
    if (!t || busy) return;
    setText("");
    push({ kind: "user", text: t });
    setBusy(true);
    try {
      const res: A2uiResponse = await bff.a2ui("sales.agent", { text: t });
      renderer.process(res);
      for (const id of newSurfaces(res)) push({ kind: "agent", surfaceId: id });
    } catch (e) {
      push({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="chat" aria-label={config.assistantName}>
      <h2>{config.assistantName}</h2>
      <div className="chat-log" ref={logRef}>
        {entries.length === 0 ? <p className="muted">Ask me to size storage or draft a quote.</p> : null}
        {entries.map((e) =>
          e.kind === "user" ? <div key={e.id} className="chat-msg chat-user">{e.text}</div>
          : e.kind === "error" ? <div key={e.id} className="chat-msg notice notice-error" role="alert">{e.text}</div>
          : <div key={e.id} className="chat-msg chat-agent"><renderer.Surface surfaceId={e.surfaceId} /></div>,
        )}
        {busy ? <p className="muted">Thinking…</p> : null}
      </div>
      {entries.length === 0 ? (
        <div className="chat-suggestions">{SUGGESTIONS.map((s) => <button key={s} type="button" onClick={() => send(s)}>{s}</button>)}</div>
      ) : null}
      <form className="chat-form" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Size 350 TB for VMware, 3 years" aria-label="Message" maxLength={500} />
        <button type="submit" disabled={busy}>Send</button>
      </form>
    </aside>
  );
}
