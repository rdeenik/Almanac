import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, NavLink } from "react-router-dom";
import "@everpure/tokens/css/all.css";
import "@everpure/a2ui-react/styles.css";
import "./site.css";
import { Gallery } from "./pages/Gallery.js";
import { Home } from "./pages/Home.js";
import { Services } from "./pages/Services.js";
import { ServiceDetail } from "./pages/ServiceDetail.js";
import { Design } from "./pages/Design.js";
import { Packages } from "./pages/Packages.js";
import { Skills } from "./pages/Skills.js";

function Shell() {
  return (
    <div className="site" data-ep-theme="pure1">
      <header className="site-header">
        <NavLink to="/" className="brand">Almanac</NavLink>
        <nav>
          <NavLink to="/services">Services</NavLink>
          <NavLink to="/components">Components</NavLink>
          <NavLink to="/design">Design</NavLink>
          <NavLink to="/packages">Packages</NavLink>
          <NavLink to="/skills">Skills</NavLink>
        </nav>
      </header>
      <main className="site-main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/services" element={<Services />} />
          <Route path="/services/:id" element={<ServiceDetail />} />
          <Route path="/components" element={<Gallery />} />
          <Route path="/design" element={<Design />} />
          <Route path="/packages" element={<Packages />} />
          <Route path="/skills" element={<Skills />} />
          <Route path="*" element={<p>Not found.</p>} />
        </Routes>
      </main>
      <footer className="site-footer">Everpure Almanac prototype. All data is illustrative.</footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<BrowserRouter><Shell /></BrowserRouter>);
