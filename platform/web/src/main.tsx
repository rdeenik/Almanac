import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, NavLink, Link, useLocation } from "react-router-dom";
import "@purplestar/tokens/css/all.css";
import "@purplestar/a2ui-react/styles.css";
import "./site.css";
import { Gallery } from "./pages/Gallery.js";
import { Home } from "./pages/Home.js";
import { Services } from "./pages/Services.js";
import { ServiceDetail } from "./pages/ServiceDetail.js";
import { Design } from "./pages/Design.js";
import { Packages } from "./pages/Packages.js";
import { Skills } from "./pages/Skills.js";
import { Apps } from "./pages/Apps.js";
import { Logo } from "./ui.js";

const NAV = [
  ["/services", "Services"],
  ["/apps", "Apps"],
  ["/components", "Components"],
  ["/design", "Design"],
  ["/packages", "Packages"],
  ["/skills", "Skills"],
] as const;

function Shell() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition ${isActive ? "bg-violet-50 text-violet-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`;
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 font-sans text-slate-800 antialiased">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-lg">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5" onClick={() => setOpen(false)}>
            <Logo />
            <span className="text-lg font-semibold tracking-tight text-slate-900">Almanac</span>
            <span className="badge badge-brand hidden sm:inline-flex">service registry</span>
          </Link>
          <nav className="hidden items-center gap-1 md:flex">
            {NAV.map(([to, label]) => <NavLink key={to} to={to} className={link}>{label}</NavLink>)}
          </nav>
          <div className="ml-auto hidden items-center gap-2 md:flex">
            <Link to="/skills" className="btn">Connect your agent</Link>
            <Link to="/services" className="btn btn-primary">Browse services</Link>
          </div>
          <button type="button" className="btn ml-auto md:hidden" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={open ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
          </button>
        </div>
        {open && (
          <nav className="flex flex-col gap-1 border-t border-slate-200 px-4 py-3 md:hidden">
            {NAV.map(([to, label]) => <NavLink key={to} to={to} className={link} onClick={() => setOpen(false)}>{label}</NavLink>)}
          </nav>
        )}
      </header>
      <main key={pathname} className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 lg:px-8">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/services" element={<Services />} />
          <Route path="/services/:id" element={<ServiceDetail />} />
          <Route path="/components" element={<Gallery />} />
          <Route path="/design" element={<Design />} />
          <Route path="/packages" element={<Packages />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="/apps" element={<Apps />} />
          <Route path="*" element={<div className="py-20 text-center"><p className="text-5xl font-semibold brand-text">404</p><p className="mt-3 text-slate-500">This page isn't in the almanac.</p><Link to="/" className="btn mt-6">Back home</Link></div>} />
        </Routes>
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-slate-500 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2"><Logo className="size-6! rounded-md" /> Almanac · prototype</div>
          <div>All data is illustrative.</div>
        </div>
      </footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<BrowserRouter><Shell /></BrowserRouter>);
