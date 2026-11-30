import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { ChatPanel, ProposalRedirect, metaLine, usePortal } from "@purplestar/portal-kit";
import { PurpleStarLogo } from "./brand.js";
import { Bell, Chat, Menu, Search, User } from "./icons.js";
import { Home } from "./pages/Home.js";
import { OpportunitiesPage, OpportunityDetail, QuotesPage, QuoteRoute } from "./pages/Opportunities.js";
import { Stub } from "./pages/Stub.js";

const NAV = [
  { to: "/", label: "Home", end: true },
  { to: "/opportunities", label: "Opportunities" },
  { to: "/quotes", label: "Quotes" },
  { to: "/s/products", label: "Products" },
  { to: "/s/resources", label: "Resources" },
  { to: "/s/training", label: "Training" },
];

/** Closes a popover on outside click or Escape. */
function Popover({ label, icon, badge, children }: { label: string; icon: ReactNode; badge?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div className="pp-pop" ref={ref}>
      <button type="button" className="pp-iconbtn" aria-label={label} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>
        {icon}
        {badge ? <span className="pp-dot" aria-hidden="true">{badge}</span> : null}
      </button>
      {open ? <div className="pp-pop__panel" role="menu">{children}</div> : null}
    </div>
  );
}

export function App() {
  const { session, toast, resetDemo } = usePortal();
  const [chatOpen, setChatOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMenuOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);

  return (
    <div className="pp-app">
      <a className="pp-skip" href="#main">Skip to content</a>
      <div className="pp-utility">
        <div className="pp-wrap pp-utility__in">
          <span>PurpleStar Partner Program</span>
          <span className="pp-utility__right">
            <button type="button" className="pp-link-btn" onClick={resetDemo}>Reset demo</button>
            <span className="pp-locale">US / EN</span>
            <span className="pp-persona" title="Demo stand-in for sign-in">Persona: {session?.persona ?? "…"}</span>
          </span>
        </div>
      </div>
      <header className="pp-header">
        <div className="pp-wrap pp-header__in">
          <Link to="/" className="pp-logo" aria-label="PurpleStar partner portal home"><PurpleStarLogo /></Link>
          <nav className={`pp-nav${menuOpen ? " is-open" : ""}`} aria-label="Main">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `pp-nav__link${isActive ? " is-active" : ""}`}>{n.label}</NavLink>
            ))}
          </nav>
          <form className="pp-search" role="search" onSubmit={(e) => e.preventDefault()}>
            <Search />
            <input type="search" placeholder="Search" aria-label="Search" title="Search is demo only" />
          </form>
          <div className="pp-actions">
            <button type="button" className="pp-assist" onClick={() => setChatOpen(!chatOpen)} aria-expanded={chatOpen}>
              <Chat /> <span>Quote assistant</span>
            </button>
            <Popover label="Notifications, 3 new" icon={<Bell />} badge={3}>
              <p className="pp-pop__h">Notifications</p>
              <ul className="pp-notes">
                <li><strong>Deal registration approved</strong><span>Northwind Logistics, 006-8KX2</span></li>
                <li><strong>New: refresh guide</strong><span>Resources</span></li>
                <li><strong>Training reminder</strong><span>Pre-sales fundamentals, due this month</span></li>
              </ul>
              <p className="pp-pop__f">Demo content only</p>
            </Popover>
            <Popover label="Profile menu" icon={<User />}>
              <p className="pp-pop__h">Alex Morgan</p>
              <p className="pp-pop__s">Partner sales engineer, Northwind Partners</p>
              <ul className="pp-menu">
                <li><button type="button">My profile</button></li>
                <li><button type="button">Company settings</button></li>
                <li><button type="button">Sign out</button></li>
              </ul>
              <p className="pp-pop__f">Demo only, nothing here is wired up</p>
            </Popover>
            <button type="button" className="pp-iconbtn pp-burger" aria-label="Menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><Menu /></button>
          </div>
        </div>
      </header>

      <main id="main" className="pp-main">
        <Routes>
          <Route path="/" element={<Home onAsk={() => setChatOpen(true)} />} />
          <Route path="/opportunities" element={<OpportunitiesPage />} />
          <Route path="/opportunities/:oppId" element={<OpportunityDetail />} />
          <Route path="/quotes" element={<QuotesPage />} />
          <Route path="/quote/:quoteId" element={<QuoteRoute />} />
          <Route path="/proposal/:quoteId" element={<div className="pp-wrap pp-page"><ProposalRedirect /></div>} />
          <Route path="/s/:page" element={<Stub />} />
          <Route path="*" element={<Stub />} />
        </Routes>
      </main>

      <aside className={`pp-drawer${chatOpen ? " is-open" : ""}`} aria-hidden={!chatOpen} {...(!chatOpen ? { inert: true } : {})}>
        <ChatPanel onClose={() => setChatOpen(false)} />
      </aside>
      {!chatOpen ? (
        <button type="button" className="pp-fab" onClick={() => setChatOpen(true)} aria-label="Open quote assistant"><Chat /></button>
      ) : null}

      <footer className="pp-footer">
        <div className="pp-wrap">
          <div className="pp-footer__top">
            <PurpleStarLogo light />
            <p>Partner portal prototype. Layout, content and links are placeholders for demonstration.</p>
          </div>
          <div className="pp-footer__cols">
            {[
              ["Sell", ["Opportunities", "Quotes", "Deal registration", "Price list"]],
              ["Learn", ["Training", "Certifications", "Webinars", "Resource library"]],
              ["Platform", ["Products", "Assure subscriptions", "Cyber resilience", "AI data"]],
              ["Support", ["Partner support", "Contact your PTM", "Status", "Community"]],
            ].map(([h, items]) => (
              <div key={h as string}>
                <h2>{h as string}</h2>
                <ul>{(items as string[]).map((i) => <li key={i}><Link to="/s/demo">{i}</Link></li>)}</ul>
              </div>
            ))}
          </div>
          <div className="pp-footer__legal">
            <span>Illustrative pricing and content, demo only.</span>
            <span className="pp-meta" title={metaLine()}>A2UI 1.0</span>
            {toast ? <span className="pp-toast" role="status">{toast}</span> : null}
          </div>
        </div>
      </footer>
    </div>
  );
}
