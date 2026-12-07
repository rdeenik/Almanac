import { useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { ChatPanel, ProposalRedirect, QuotePage, metaLine, useColorScheme, useOpportunities, usePortal, type SchemePreference } from "@purplestar/portal-kit";
import { PurpleStarMark } from "./brand.js";
import { Home } from "./pages/Home.js";
import { OppDetail, Pipeline, Quotes } from "./pages/Pipeline.js";
import { isTyping } from "./rows.js";

const NAV = [
  { to: "/", label: "Home", key: "H", end: true },
  { to: "/pipeline", label: "Pipeline", key: "P" },
  { to: "/quotes", label: "Quotes", key: "Q" },
  { to: "/s/accounts", label: "Accounts", key: "A" },
  { to: "/s/forecast", label: "Forecast", key: "F" },
];

/** Command bar: jump to pages and quotes from the keyboard. */
function CommandBar({ inputRef, onChat }: { inputRef: React.RefObject<HTMLInputElement | null>; onChat: () => void }) {
  const nav = useNavigate();
  const { resetDemo, config } = usePortal();
  const { data } = useOpportunities();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);

  const items = useMemo(() => {
    const base = [
      ...NAV.map((n) => ({ label: `Go to ${n.label}`, run: () => nav(n.to) })),
      { label: "Toggle agent chat", run: onChat },
      ...(config.showReset ? [{ label: "Reset demo", run: () => void resetDemo() }] : []),
      ...(data?.flatMap((o) => o.quotes.map((x) => ({ label: `Open ${x.quoteId} · ${o.account}`, run: () => nav(`/quote/${x.quoteId}`) }))) ?? []),
    ];
    const needle = q.trim().toLowerCase();
    return needle ? base.filter((i) => i.label.toLowerCase().includes(needle)) : base;
  }, [q, data, nav, onChat, resetDemo]);

  const run = (i: number) => { items[i]?.run(); setQ(""); setOpen(false); inputRef.current?.blur(); };
  return (
    <div className="sc-cmd">
      <input
        ref={inputRef} value={q} role="combobox" aria-expanded={open} aria-controls="sc-cmd-list" aria-label="Command bar"
        placeholder="Jump to…   /" autoComplete="off"
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => { setQ(e.target.value); setSel(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { setSel((s) => Math.min(items.length - 1, s + 1)); e.preventDefault(); }
          else if (e.key === "ArrowUp") { setSel((s) => Math.max(0, s - 1)); e.preventDefault(); }
          else if (e.key === "Enter") run(sel);
          else if (e.key === "Escape") { setQ(""); inputRef.current?.blur(); }
        }}
      />
      {open ? (
        <ul id="sc-cmd-list" className="sc-cmd__list" role="listbox">
          {items.slice(0, 10).map((it, i) => (
            <li key={it.label} role="option" aria-selected={i === sel} className={i === sel ? "is-sel" : ""} onMouseDown={(e) => { e.preventDefault(); run(i); }}>{it.label}</li>
          ))}
          {items.length === 0 ? <li className="sc-dim">No match</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

const SCHEMES: { id: SchemePreference; label: string }[] = [{ id: "system", label: "Auto" }, { id: "light", label: "Light" }, { id: "dark", label: "Dark" }];

/** Daylight or Dusk: follows the system unless the user picks one (remembered on this device). */
function SchemeSwitch() {
  const { preference, setPreference } = useColorScheme();
  return (
    <div className="sc-seg" role="radiogroup" aria-label="Appearance">
      {SCHEMES.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={preference === s.id} className={preference === s.id ? "is-on" : ""} onClick={() => setPreference(s.id)}>{s.label}</button>
      ))}
    </div>
  );
}

function Stub({ name }: { name: string }) {
  return <div className="sc-pad"><h1 className="sc-h1">{name}</h1><p className="pk-muted">Demo only. The working parts are Home, Pipeline, Quotes and the agent.</p></div>;
}

export function App() {
  const { session, toast } = usePortal();
  const [chatOpen, setChatOpen] = useState(() => window.innerWidth > 1180); // docked on desktop, closed on tablet
  const cmdRef = useRef<HTMLInputElement>(null);
  const chatInput = useRef<HTMLInputElement>(null);
  const toggleChat = useMemo(() => () => setChatOpen((o) => !o), []);

  // Global shortcuts: "/" or Ctrl/Cmd+K focus the command bar, "c" toggles the chat.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); cmdRef.current?.focus(); return; }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); cmdRef.current?.focus(); }
      else if (e.key === "c") { e.preventDefault(); setChatOpen(true); setTimeout(() => chatInput.current?.focus(), 0); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="sc-app">
      <a className="sc-skip" href="#main">Skip to content</a>
      <header className="sc-top">
        <span className="sc-brand"><PurpleStarMark size={20} /> <b>Command Center</b></span>
        <CommandBar inputRef={cmdRef} onChat={toggleChat} />
        <span className="sc-top__r">
          {toast ? <span className="sc-toast" role="status">{toast}</span> : null}
          <SchemeSwitch />
          <button type="button" className="sc-btn" onClick={toggleChat} aria-pressed={chatOpen}>Agent <kbd>c</kbd></button>
          <span className="sc-persona" title="Persona from the access token">{session?.persona ?? "…"}</span>
        </span>
      </header>
      <div className={`sc-body${chatOpen ? " has-chat" : ""}`}>
        <nav className="sc-side" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `sc-side__link${isActive ? " is-active" : ""}`}>
              <kbd>{n.key}</kbd><span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <main id="main" className="sc-main">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/opp/:oppId" element={<OppDetail />} />
            <Route path="/quotes" element={<Quotes />} />
            <Route path="/quote/:quoteId" element={<div className="sc-pad sc-pad--quote"><QuotePage backTo="/quotes" backLabel="← Quotes" /></div>} />
            <Route path="/s/accounts" element={<Stub name="Accounts" />} />
            <Route path="/s/forecast" element={<Stub name="Forecast" />} />
            <Route path="/proposal/:quoteId" element={<div className="sc-pad"><ProposalRedirect /></div>} />
            <Route path="/s/:page" element={<Stub name="Demo" />} />
            <Route path="*" element={<Stub name="Not found" />} />
          </Routes>
        </main>
        <aside className="sc-chat" hidden={!chatOpen} aria-label="Agent chat">
          <ChatPanel onClose={() => setChatOpen(false)} inputRef={chatInput} />
        </aside>
      </div>
      <footer className="sc-foot"><span><kbd>/</kbd> command</span><span><kbd>j</kbd><kbd>k</kbd> move</span><span><kbd>↵</kbd> open</span><span><kbd>c</kbd> chat</span><span className="sc-foot__r" title={metaLine()}>Illustrative data</span></footer>
    </div>
  );
}
