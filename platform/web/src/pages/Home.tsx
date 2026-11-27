import { Link } from "react-router-dom";

export function Home() {
  const origin = location.origin;
  return (
    <section className="prose">
      <h1>Almanac</h1>
      <p>Where Everpure services are discovered and documented, for every protocol they offer: A2UI surfaces, APIs, MCP servers and A2A agents. Services own logic, pricing and permissions. Apps own layout, navigation and theme.</p>

      <h2>Building an app</h2>
      <ol>
        <li>Find services on <Link to="/services">Services</Link>, or connect the MCP server: <code>{origin}/mcp</code>.</li>
        <li>Resolve exact versions: <code>POST {origin}/api/v1/resolve</code> with <code>{`{ "services": [{ "id": "sales.quote" }], "theme": "pure1" }`}</code>. It returns tarball URLs, an install command and the renderer setup.</li>
        <li>Call services from your server side only (a BFF) with your app's client credentials from <code>{origin}/oauth/token</code>. Browsers never hold secrets.</li>
        <li>Theme with <Link to="/design">design tokens</Link>; see every component on <Link to="/components">Components</Link>.</li>
        <li>Validate with <code>/api/v1/validate/app</code>, then register your dependencies.</li>
      </ol>
      <p>The <Link to="/skills">build-with-everpure-services skill</Link> walks a coding agent through all of this.</p>

      <h2>Publishing a service</h2>
      <ol>
        <li>An admin creates your service and gives you a registration key and client credentials (once).</li>
        <li>Verify Almanac tokens offline with the JWKS at <code>{origin}/.well-known/jwks.json</code>.</li>
        <li>Serve <code>/.well-known/service-manifest.json</code> (schema: <a href="/schemas/service/v1.json">/schemas/service/v1.json</a>) and example payloads.</li>
        <li>Check with <code>/api/v1/validate/manifest</code> and <code>/api/v1/validate/payload</code>, then register after each deploy.</li>
      </ol>
      <p>The <Link to="/skills">publish-an-everpure-service skill</Link> has the details.</p>

      <p className="muted small">Prototype: all data is illustrative. Reads are public for now; they go behind SSO before any real data.</p>
    </section>
  );
}
