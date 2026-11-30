import { Link } from "react-router-dom";
import { useOpportunities } from "@purplestar/portal-kit";
import { NewQuoteButton, ProposalBadge, QuoteLine } from "./parts.js";
import { CardArt, HeroArt } from "../art.js";
import { Arrow, Cap, Deal, Help, Quote, Tag, Toolbox } from "../icons.js";

const QUICK = [
  { label: "Register a deal", icon: <Deal />, to: "/s/deal-registration" },
  { label: "Create a quote", icon: <Quote />, to: "/opportunities" },
  { label: "Price list", icon: <Tag />, to: "/s/price-list" },
  { label: "Sales tools", icon: <Toolbox />, to: "/s/resources" },
  { label: "Training", icon: <Cap />, to: "/s/training" },
  { label: "Get support", icon: <Help />, to: "/s/support" },
];
const PROMOS = [
  { tag: "Sample promotion", title: "Refresh accelerator", body: "A sample campaign card for partners refreshing aging arrays. Content is placeholder text." },
  { tag: "Sample promotion", title: "AI-ready data starter kit", body: "Sample material for positioning a unified data platform for analytics and AI workloads." },
  { tag: "Sample promotion", title: "Cyber resilience workshop", body: "Sample enablement for running a recovery-readiness conversation with customers." },
];
const NEWS = [
  { date: "Nov 18, 2026", tag: "Partner news", title: "Partner portal prototype goes live for internal review" },
  { date: "Nov 12, 2026", tag: "Product", title: "What server-driven UI means for partner experiences" },
  { date: "Nov 04, 2026", tag: "Training", title: "New pre-sales learning path: sizing and TCO conversations" },
];

export function Home({ onAsk }: { onAsk: () => void }) {
  const { data } = useOpportunities();
  const recent = data?.filter((o) => o.quotes.length).slice(0, 3) ?? [];
  return (
    <>
      <section className="pp-hero">
        <div className="pp-wrap pp-hero__in">
          <div>
            <p className="pp-kicker">Partner program</p>
            <h1 className="pp-display">Grow your business with <span>a data platform</span> customers want.</h1>
            <p className="pp-lede">Size, quote and propose in minutes. Everything you need to win data-platform deals, in one place. Illustrative demo content.</p>
            <div className="pp-cta">
              <button type="button" className="pp-btn" onClick={onAsk}>Ask the Quote assistant</button>
              <Link className="pp-btn pp-btn--ghost" to="/opportunities">View opportunities</Link>
            </div>
          </div>
          <div className="pp-hero__art"><HeroArt /></div>
        </div>
      </section>

      {/* Where do I continue? Right under the hero, before quick links and sample content. */}
      <section className="pp-band">
        <div className="pp-wrap pp-section">
          <div className="pp-section__head"><h2 className="pp-h2">Continue where you left off</h2><Link className="pp-more" to="/opportunities">All opportunities <Arrow /></Link></div>
          <div className="pp-cards">
            {recent.length === 0 ? <p className="pk-muted">No quotes yet. Create one from <Link className="pp-more" to="/opportunities">Opportunities</Link>.</p> : null}
            {recent.map((o) => (
              <article key={o.id} className="pp-card pp-card--plain">
                <div className="pp-card__body">
                  <span className="pp-tag">{o.stage}</span>
                  <h3>{o.account}</h3>
                  <p>{o.name}</p>
                  <ProposalBadge o={o} />
                  <div className="pp-opp__quotes pp-opp__quotes--col">{o.quotes.map((q) => <QuoteLine key={q.quoteId} q={q} />)}</div>
                  <NewQuoteButton o={o} />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="pp-wrap pp-section" aria-labelledby="quick">
        <h2 id="quick" className="pp-h2">Quick links</h2>
        <ul className="pp-quick">
          {QUICK.map((q) => (
            <li key={q.label}><Link to={q.to}><span className="pp-quick__icon">{q.icon}</span><span>{q.label}</span></Link></li>
          ))}
        </ul>
      </section>

      <section className="pp-wrap pp-section" aria-labelledby="promos">
        <div className="pp-section__head"><h2 id="promos" className="pp-h2">Featured promotions</h2><span className="pk-muted">Sample content</span></div>
        <div className="pp-cards">
          {PROMOS.map((p, i) => (
            <article key={p.title} className="pp-card">
              <CardArt n={i} />
              <div className="pp-card__body">
                <span className="pp-tag">{p.tag}</span>
                <h3>{p.title}</h3>
                <p>{p.body}</p>
                <Link className="pp-more" to="/s/promotions">Learn more <Arrow /></Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="pp-wrap pp-section" aria-labelledby="news">
        <div className="pp-section__head"><h2 id="news" className="pp-h2">News and updates</h2><span className="pk-muted">Sample content</span></div>
        <div className="pp-cards">
          {NEWS.map((n, i) => (
            <article key={n.title} className="pp-card pp-news">
              <CardArt n={i + 1} />
              <div className="pp-card__body">
                <p className="pp-news__meta"><span className="pp-tag">{n.tag}</span> {n.date}</p>
                <h3>{n.title}</h3>
              </div>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
