import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Link } from "react-router-dom";
import { useEffect, useState, createContext, useContext } from "react";
import { RENDERER_VERSION, COVERAGE } from "@everpure/a2ui-react";
import { bff, type Session } from "./bff.js";
import type { PortalConfig } from "./config.js";
import { OpportunityList } from "./pages/OpportunityList.js";
import { QuotePage } from "./pages/QuotePage.js";
import { ProposalPage } from "./pages/ProposalPage.js";
import { ChatPanel } from "./chat/ChatPanel.js";
import "./portal.css";

export type { PortalConfig } from "./config.js";

const ConfigContext = createContext<PortalConfig>(null as never);
export const usePortalConfig = () => useContext(ConfigContext);

function Shell({ config }: { config: PortalConfig }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(true);
  useEffect(() => { bff.session().then(setSession, (e) => setSessionError(e.message)); }, []);
  const coverage = Object.entries(COVERAGE).map(([id, v]) => `${/catalogs\/([^/]+)\/(v\d+)/.exec(id)?.slice(1).join("/")}@${v}`).join(" · ");
  return (
    <ConfigContext.Provider value={config}>
      <div className="portal">
        <header className="portal-header">
          <Link to="/" className="portal-brand">{config.title}</Link>
          <span className="portal-tagline">{config.tagline}</span>
          <span className="portal-spacer" />
          {session ? <span className="persona-badge" title={`App ${session.appId}, from the access token`}>Persona: {session.persona}</span> : null}
          {sessionError ? <span className="persona-badge persona-error">{sessionError}</span> : null}
          <button type="button" className="chat-toggle" onClick={() => setChatOpen((o) => !o)} aria-label={`${chatOpen ? "Hide" : "Show"} ${config.assistantName}`}>
            <span className="label-long">{chatOpen ? "Hide" : "Show"} {config.assistantName}</span><span className="label-short">Assistant</span>
          </button>
        </header>
        <div className={`portal-body ${chatOpen ? "with-chat" : ""}`}>
          <main className="portal-main">
            <Routes>
              <Route path="/" element={<OpportunityList />} />
              <Route path="/quote/:quoteId" element={<QuotePage />} />
              <Route path="/proposal/:quoteId" element={<ProposalPage />} />
              <Route path="*" element={<p>Not found. <Link to="/">Back to opportunities</Link></p>} />
            </Routes>
          </main>
          {chatOpen ? <ChatPanel /> : null}
        </div>
        <footer className="portal-footer">
          <span>@everpure/a2ui-react {RENDERER_VERSION}</span>
          <span>catalogs {coverage}</span>
          <span>A2UI 1.0</span>
          {config.showReset ? <ResetButton /> : null}
        </footer>
      </div>
    </ConfigContext.Provider>
  );
}

function ResetButton() {
  const [state, setState] = useState("");
  return (
    <button type="button" className="link-button" onClick={async () => {
      try { await bff.reset(); setState("Demo reset"); setTimeout(() => location.assign("/"), 600); } catch (e) { setState((e as Error).message); }
    }}>Reset demo{state ? `: ${state}` : ""}</button>
  );
}

export function mountPortal(config: PortalConfig) {
  document.body.setAttribute("data-ep-theme", config.theme);
  document.title = config.title;
  createRoot(document.getElementById("root")!).render(<BrowserRouter><Shell config={config} /></BrowserRouter>);
}
