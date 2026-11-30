import { Link, useParams } from "react-router-dom";

export function Stub() {
  const { page = "page" } = useParams();
  return (
    <div className="pp-wrap pp-page">
      <p className="pp-kicker">Demo only</p>
      <h1 className="pp-h1">{page.charAt(0).toUpperCase() + page.slice(1)}</h1>
      <p className="pp-lede">This section of the partner portal is a placeholder. The working parts are Opportunities, Quotes and the Quote assistant.</p>
      <Link className="pp-btn" to="/opportunities">Go to opportunities</Link>
    </div>
  );
}
