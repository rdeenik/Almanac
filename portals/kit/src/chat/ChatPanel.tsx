import { useMemo, useRef, useState, useEffect, type Ref } from "react";
import { createRenderer } from "@purplestar/a2ui-react";
import type { A2uiResponse } from "@purplestar/contracts";
import { usePortal } from "../context.js";
import { bff } from "../bff.js";
import { routeAction } from "../actions.js";

type Entry = { id: number; kind: "user"; text: string } | { id: number; kind: "agent"; surfaceId: string } | { id: number; kind: "error"; text: string };
type NewEntry = Entry extends infer E ? (E extends Entry ? Omit<E, "id"> : never) : never;

const newSurfaces = (res: A2uiResponse | void) =>
  (res?.messages ?? []).flatMap((m) => ("createSurface" in m ? [(m as { createSurface: { surfaceId: string } }).createSurface.surfaceId] : []));

/** Chat with the sales agent. Replies are A2UI surfaces drawn with the same catalog components as the quote flow.
 * The shell decides where it lives (drawer, docked) and passes onClose / inputRef. */
export function ChatPanel({ onClose, inputRef }: { onClose?: () => void; inputRef?: Ref<HTMLInputElement> }) {
  const { config, onPortalAction } = usePortal();
  const actionRef = useRef(onPortalAction);
  actionRef.current = onPortalAction;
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
        const res = await routeAction(a, (name, ctx) => actionRef.current(name, ctx));
        // A reply in a new surface is a new agent message; earlier messages stay as they are.
        for (const id of newSurfaces(res)) push({ kind: "agent", surfaceId: id });
        return res;
      } catch (e) {
        push({ kind: "error", text: (e as Error).message });
      }
    },
    // Lists pick up quotes created from chat.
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
    <section className="pk-chat" aria-label={config.chat.title}>
      <div className="pk-chat__head">
        <h2 className="pk-chat__title">{config.chat.title}</h2>
        {onClose ? <button type="button" className="pk-icon-btn" onClick={onClose} aria-label="Close chat">×</button> : null}
      </div>
      <div className="pk-chat__log" ref={logRef}>
        {entries.length === 0 ? (
          <div className="pk-chat__empty">
            <p className="pk-muted">{config.chat.placeholder}</p>
            {config.chat.examples.map((ex) => <button key={ex} type="button" className="pk-example" onClick={() => void send(ex)}>{ex}</button>)}
          </div>
        ) : null}
        {entries.map((e) =>
          e.kind === "user" ? <div key={e.id} className="pk-bubble pk-bubble--user">{e.text}</div>
          : e.kind === "error" ? <div key={e.id} className="pk-error" role="alert">{e.text}</div>
          : <div key={e.id} className="pk-bubble pk-bubble--agent"><renderer.Surface surfaceId={e.surfaceId} /></div>,
        )}
        {busy ? <p className="pk-muted">Thinking…</p> : null}
      </div>
      <form className="pk-chat__form" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a request…" aria-label="Message" maxLength={500} />
        <button type="submit" disabled={busy || !text.trim()}>Send</button>
      </form>
    </section>
  );
}
