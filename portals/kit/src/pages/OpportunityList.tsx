import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { bff, type Opportunity } from "../bff.js";

export function OpportunityList() {
  const [opps, setOpps] = useState<Opportunity[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const load = () => bff.opportunities().then(setOpps, (e) => setError(e.message));
    void load();
    window.addEventListener("ep:quote-created", load);
    return () => window.removeEventListener("ep:quote-created", load);
  }, []);
  if (error) return <div className="notice notice-error">{error}</div>;
  if (!opps) return <p className="muted">Loading opportunities…</p>;
  return (
    <section>
      <h1>Opportunities</h1>
      <div className="portal-card"><table className="portal-table">
        <thead><tr><th>Opportunity</th><th>Account</th><th>ID</th><th>Quote</th></tr></thead>
        <tbody>
          {opps.map((o) => (
            <tr key={o.id}>
              <td>{o.name}</td>
              <td>{o.account}</td>
              <td><code>{o.id}</code></td>
              <td>{o.quotes.length
                ? <span className="quote-links">{o.quotes.map((q) => <Link key={q.id} to={`/quote/${q.id}`}>Open {q.id}</Link>)}</span>
                : <span className="muted">No quote yet. Ask the assistant to size one.</span>}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </section>
  );
}
