// proposal-portal: the customer's proposal at GET /proposals/:quoteId?t=<share token>. A capability URL: the token is
// signed by sales.proposal with a secret only it and this Worker hold, and expires after 30 days. A missing, expired or
// wrong token gets the same 404 as an unknown quote. Data comes from sales.proposal with this portal's own
// customer-persona credentials. No other routes.
import { verifyShareToken } from "@purplestar/auth";
import THEME_CSS from "@purplestar/tokens/css/proposal-vars.css";
import PAGE_CSS from "./page.css";
import { bindingSource, type ProposalSource, type SourceEnv } from "./client.js";
import { notFoundPage, renderProposal } from "./page.js";

export interface Env extends SourceEnv { PROPOSAL_SHARE_SECRET?: string }

const HEADERS = {
  "content-type": "text/html; charset=utf-8",
  // The token is in the URL: never send it on, never cache or index the page.
  "referrer-policy": "no-referrer",
  "cache-control": "private, no-store",
  "x-robots-tag": "noindex, nofollow",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
};
const QUOTE = /^\/proposals\/(Q-\d{3,6})$/;

export function createHandler(opts: { source: (env: Env) => ProposalSource; css: string; now?: () => Date }) {
  return async (req: Request, env: Env): Promise<Response> => {
    const url = new URL(req.url);
    const page = (status: number, body: string) => new Response(req.method === "HEAD" ? null : body, { status, headers: HEADERS });
    if (req.method !== "GET" && req.method !== "HEAD") return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
    if (url.pathname === "/health") return Response.json({ ok: true });
    const m = QUOTE.exec(url.pathname);
    // The token is checked before anything is read, so a bad link learns nothing.
    if (!m || !env.PROPOSAL_SHARE_SECRET || !(await verifyShareToken(env.PROPOSAL_SHARE_SECRET, "proposal", m[1], url.searchParams.get("t")))) return page(404, notFoundPage(opts.css));
    try {
      const d = await opts.source(env).get(m[1]);
      if (!d) return page(404, notFoundPage(opts.css));
      return page(200, renderProposal(d, opts.css, (opts.now ?? (() => new Date()))()));
    } catch (e) {
      console.error("proposal-portal", e instanceof Error ? e.message : "error");
      return page(503, notFoundPage(opts.css).replace("This link isn't valid.", "The proposal isn't available right now.").replace("It may have expired. Please ask your account team for a new link.", "Please try again in a minute."));
    }
  };
}

let source: ProposalSource | null = null;
const handler = createHandler({ css: THEME_CSS + PAGE_CSS, source: (env) => (source ??= bindingSource(env)) });
export default { fetch: (req: Request, env: Env) => handler(req, env) } satisfies ExportedHandler<Env>;
