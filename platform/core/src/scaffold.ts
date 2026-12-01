// scaffold_app: a file set for a new app (React + Vite SPA plus a BFF Worker). A remote MCP server can't write to
// the agent's workspace, so the tool returns files and commands.
import type { ResolveResult } from "./resolve.js";

export interface ScaffoldInput { appName: string; framework?: "react-vite"; theme: string; platformUrl: string }
export interface ScaffoldOutput { files: { path: string; content: string }[]; commands: string[]; notes: string[] }

type Resolved = Extract<ResolveResult, { ok: true }> & {
  services: { id: string; personas: string[]; scopes: string[]; interfaces: { a2ui?: { endpoint: string; surfaces: { id: string; summary: string; inputs: Record<string, string> }[]; actions: Record<string, string> } } }[];
  catalogs: { id: string; version: string }[];
  packages: Record<string, { version: string; tarball: string }>;
};

const workerName = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "purplestar-app";
const bindingName = (serviceId: string) => serviceId.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
/** sales-quote.<sub>.workers.dev -> sales-quote (same-account Workers are reached by service binding). */
const workerFromHost = (url: string) => { try { const h = new URL(url).hostname; return h.endsWith(".workers.dev") ? h.split(".")[0] : null; } catch { return null; } };

export function scaffoldApp(input: ScaffoldInput, r: Resolved): ScaffoldOutput {
  const name = workerName(input.appName);
  const platform = input.platformUrl.replace(/\/$/, "");
  const theme = input.theme;
  const a2uiServices = r.services.filter((s) => s.interfaces.a2ui);

  const serviceConfig: Record<string, { binding: string; origin: string; actions: string[] }> = {};
  for (const s of a2uiServices) {
    const a = s.interfaces.a2ui!;
    serviceConfig[s.id] = { binding: bindingName(s.id), origin: new URL(a.endpoint).origin, actions: Object.keys(a.actions) };
  }
  const bindings = [
    ...(workerFromHost(platform) ? [{ binding: "ALMANAC", service: workerFromHost(platform)! }] : []),
    ...a2uiServices.flatMap((s) => { const w = workerFromHost(s.interfaces.a2ui!.endpoint); return w ? [{ binding: bindingName(s.id), service: w }] : []; }),
  ];
  const surfaces = a2uiServices.flatMap((s) => s.interfaces.a2ui!.surfaces.map((x) => ({
    serviceId: s.id, id: x.id, summary: x.summary,
    openAction: Object.keys(s.interfaces.a2ui!.actions).find((a) => a.endsWith(".open")) ?? null,
    inputs: Object.fromEntries(Object.keys(x.inputs ?? {}).map((k) => [k, ""])),
  })));

  const peers = { "@a2ui/react": "^0.16.1", "@a2ui/web_core": "^0.16.1", zod: "^3.25.76", react: "^19.2.0", "react-dom": "^19.2.0" };
  const pkg = {
    name, private: true, version: "0.1.0", type: "module",
    scripts: { build: "vite build", dev: "vite build && wrangler dev", deploy: "vite build && wrangler deploy", typecheck: "tsc --noEmit" },
    // Platform packages are pinned to exact tarball URLs from Almanac resolve. Never use ranges for them.
    dependencies: { "@purplestar/a2ui-react": r.packages["@purplestar/a2ui-react"].tarball, "@purplestar/tokens": r.packages["@purplestar/tokens"].tarball, ...peers },
    devDependencies: { vite: "^7.2.0", "@vitejs/plugin-react": "^5.1.0", wrangler: "^4.50.0", typescript: "^5.9.0", "@types/react": "^19.2.0", "@types/react-dom": "^19.2.0", "@cloudflare/workers-types": "^5.20261125.1" },
  };

  const wrangler = {
    name,
    main: "worker/index.ts",
    compatibility_date: "2026-11-01",
    // nodejs_compat for libraries; global_fetch_strictly_public lets the HTTPS fallback reach other workers.dev hosts.
    compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"],
    assets: { directory: "./dist", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: ["/bff/*"] },
    services: bindings,
    vars: { TOKEN_ENDPOINT: `${platform}/oauth/token` },
    observability: { enabled: true },
  };

  const files: ScaffoldOutput["files"] = [
    { path: "package.json", content: JSON.stringify(pkg, null, 2) + "\n" },
    { path: "wrangler.jsonc", content: `// APP_CLIENT_ID and APP_CLIENT_SECRET are Worker secrets (wrangler secret put). Never put them here.\n${JSON.stringify(wrangler, null, 2)}\n` },
    { path: ".gitignore", content: "node_modules\ndist\n.wrangler\n.dev.vars\n" },
    // Almanac serves packages only to a caller with a credential. npm sends ALMANAC_TOKEN to Almanac's tarball URLs only.
    { path: ".npmrc", content: `//${new URL(platform).host}/:_authToken=\${ALMANAC_TOKEN}\n` },
    { path: ".dev.vars.example", content: "# Copy to .dev.vars for wrangler dev. Never commit .dev.vars.\nAPP_CLIENT_ID=\nAPP_CLIENT_SECRET=\n" },
    { path: "tsconfig.json", content: JSON.stringify({ compilerOptions: { target: "ES2022", module: "ESNext", moduleResolution: "Bundler", jsx: "react-jsx", strict: true, skipLibCheck: true, types: ["@cloudflare/workers-types"], lib: ["ES2022", "DOM", "DOM.Iterable"] }, include: ["src", "worker"] }, null, 2) + "\n" },
    { path: "vite.config.ts", content: `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\nexport default defineConfig({ plugins: [react()], build: { outDir: "dist", emptyOutDir: true } });\n` },
    { path: "index.html", content: `<!doctype html>\n<html lang="en" data-ps-theme="${theme}">\n  <head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(input.appName)}</title></head>\n  <body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>\n</html>\n` },
    { path: "public/_headers", content: "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n" },
    { path: "worker/services.ts", content: `// Generated by Almanac scaffold_app from resolve. Service ID -> binding (same account) or HTTPS origin, and its actions.\nexport const SERVICES: Record<string, { binding: string; origin: string; actions: string[] }> = ${JSON.stringify(serviceConfig, null, 2)};\n` },
    { path: "worker/index.ts", content: BFF_WORKER },
    { path: "src/surfaces.ts", content: `// Generated from Almanac resolve. Open actions and their inputs per surface.\nexport const SURFACES = ${JSON.stringify(surfaces, null, 2)} as const;\nexport const THEME = ${JSON.stringify(theme)};\nexport const CATALOGS = ${JSON.stringify(r.catalogs, null, 2)};\n// Action name -> owning service.\nexport const ACTION_SERVICE: Record<string, string> = ${JSON.stringify(Object.fromEntries(Object.entries(serviceConfig).flatMap(([id, c]) => c.actions.map((a) => [a, id]))), null, 2)};\n` },
    { path: "src/bff.ts", content: BFF_CLIENT },
    { path: "src/main.tsx", content: MAIN_TSX(theme) },
    { path: "src/App.tsx", content: APP_TSX },
    { path: "src/app.css", content: APP_CSS },
    { path: "README.md", content: readme(input.appName, platform, r) },
  ];
  return {
    files,
    commands: [
      "# Credentials first: call the MCP tool create_sandbox_app and write both values to .dev.vars without printing them (see README).",
      "# Installs authenticate: ALMANAC_TOKEN is the app's client secret (or your builder key). Read it from .dev.vars, never echo it.",
      "export ALMANAC_TOKEN=\"$(sed -n 's/^APP_CLIENT_SECRET=//p' .dev.vars)\" && npm install",
      "npm run typecheck",
      "# Store both values as Worker secrets too, without printing them (see README).",
      "npm run build",
      "npx wrangler deploy",
      "# Then call register_app with your dependencies.",
    ],
    notes: [
      "The browser only calls /bff/* on its own origin. The BFF holds the client secret, caches the Almanac token until 60 seconds before expiry, and forwards actions to services.",
      "Same-account services are reached by service binding; others over HTTPS.",
      "Style only with tokens (var(--ps-*)). Never send or hard-code colors in components.",
    ],
  };
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const BFF_WORKER = `// Backend for frontend. Holds the app's client credentials (Worker secrets), gets and caches Almanac tokens,
// and forwards A2UI actions to the owning service. The browser only ever calls /bff/* on this origin.
import { SERVICES } from "./services.js";

interface Env {
  ASSETS: Fetcher;
  ALMANAC?: Fetcher;
  APP_CLIENT_ID: string;
  APP_CLIENT_SECRET: string;
  TOKEN_ENDPOINT: string;
  [binding: string]: unknown;
}

type Cached = { token: string; exp: number; claims: Record<string, unknown> };
let cache: Cached | null = null;
let inflight: Promise<Cached> | null = null;
const REFRESH_MARGIN = 60;

class BffError extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message); } }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const claimsOf = (jwt: string) => JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));

async function fetchToken(env: Env): Promise<Cached> {
  if (!env.APP_CLIENT_ID || !env.APP_CLIENT_SECRET) throw new BffError(503, "not_configured", "No client credentials. Set APP_CLIENT_ID and APP_CLIENT_SECRET as Worker secrets.");
  const req = new Request(env.TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", authorization: "Basic " + btoa(\`\${encodeURIComponent(env.APP_CLIENT_ID)}:\${encodeURIComponent(env.APP_CLIENT_SECRET)}\`) },
    body: "grant_type=client_credentials",
  });
  const res = await (env.ALMANAC ? env.ALMANAC.fetch(req) : fetch(req));
  if (!res.ok) throw new BffError(502, "token_failed", \`Almanac refused a token (\${res.status}). Check the client credentials.\`);
  const { access_token } = (await res.json()) as { access_token: string };
  const claims = claimsOf(access_token);
  return { token: access_token, exp: Number(claims.exp), claims };
}

/** Cached until shortly before expiry. If Almanac is down, a still-valid token keeps working. */
async function getToken(env: Env, force = false): Promise<Cached> {
  const now = Math.floor(Date.now() / 1000);
  if (!force && cache && cache.exp - REFRESH_MARGIN > now) return cache;
  inflight ??= fetchToken(env).then((t) => (cache = t)).finally(() => (inflight = null));
  try { return await inflight; } catch (e) { if (cache && cache.exp > now + 5) return cache; throw e; }
}

const READABLE: Record<number, string> = {
  401: "The service didn't accept this app's credentials.",
  403: "This app isn't allowed to do that.",
  404: "Not found.",
  409: "That change isn't possible right now.",
  429: "Too many requests. Try again in a moment.",
};

async function callService(env: Env, serviceId: string, path: string, body: string) {
  const svc = SERVICES[serviceId];
  if (!svc) throw new BffError(404, "unknown_service", \`This app doesn't call \${serviceId}.\`);
  const binding = env[svc.binding] as Fetcher | undefined;
  const send = async (force: boolean) => {
    const { token } = await getToken(env, force);
    // Only these headers reach the service. Nothing the browser sent is forwarded.
    const req = new Request(\`\${svc.origin}\${path}\`, { method: "POST", body, headers: { authorization: \`Bearer \${token}\`, "content-type": "application/json", accept: "application/json" } });
    return binding ? binding.fetch(req) : fetch(req);
  };
  let res = await send(false);
  if (res.status === 401) res = await send(true);
  const out = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.ok) return json(out, res.status);
  return json({ error: out?.error ?? "service_error", message: (out?.message as string) ?? READABLE[res.status] ?? "The service had a problem." }, res.status >= 500 ? 502 : res.status);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    try {
      if (url.pathname === "/bff/session" && req.method === "GET") {
        const { claims } = await getToken(env);
        return json({ appId: String(claims.sub).replace(/^app:/, ""), persona: claims.persona, scopes: String(claims.scope).split(" "), expiresAt: claims.exp });
      }
      const m = /^\\/bff\\/a2ui\\/([a-z0-9.-]+)$/.exec(url.pathname);
      if (m && req.method === "POST") {
        const raw = await req.text();
        if (raw.length > 64 * 1024) throw new BffError(400, "too_large", "Request too large.");
        const msg = JSON.parse(raw || "null");
        const name = msg?.action?.name;
        if (msg?.version !== "1.0" || typeof name !== "string") throw new BffError(400, "invalid_request", "Send an A2UI action message.");
        // The action must belong to the service it is sent to.
        if (!SERVICES[m[1]]?.actions.includes(name)) throw new BffError(400, "wrong_service", \`Action \${name} doesn't belong to \${m[1]}.\`);
        return await callService(env, m[1], "/a2ui", JSON.stringify(msg));
      }
      if (url.pathname.startsWith("/bff/")) return json({ error: "not_found" }, 404);
    } catch (e) {
      if (e instanceof BffError) return json({ error: e.code, message: e.message }, e.status);
      console.error("bff error", e instanceof Error ? e.message : "error");
      return json({ error: "bff_error", message: "Something went wrong in the app backend." }, 502);
    }
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
`;

const BFF_CLIENT = `// Browser side: talks only to this app's own /bff/* routes. No tokens, secrets or service URLs here.
import type { ActionEvent } from "@purplestar/a2ui-react";
import { ACTION_SERVICE } from "./surfaces.js";

/** What a service sends back: A2UI messages, and outcomes such as quote.created. */
export interface ServiceResponse { messages: { createSurface?: { surfaceId: string } }[]; outcomes?: { type: string; [k: string]: unknown }[] }

async function post(path: string, body: unknown): Promise<ServiceResponse> {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => ({}))) as ServiceResponse & { message?: string };
  if (!res.ok) throw new Error(j.message ?? \`Request failed (\${res.status})\`);
  return j;
}

/** Send an action to the service that owns it (by action name). portal.* actions stay in the browser. */
export function sendAction(a: ActionEvent) {
  const serviceId = ACTION_SERVICE[a.name];
  if (!serviceId) throw new Error(\`No service handles \${a.name}\`);
  return post(\`/bff/a2ui/\${serviceId}\`, { version: "1.0", action: a });
}

export async function session() {
  const r = await fetch("/bff/session");
  if (!r.ok) throw new Error("Not configured yet: set the app's client credentials.");
  return r.json() as Promise<{ appId: string; persona: string; scopes: string[] }>;
}
`;

const MAIN_TSX = (theme: string) => `import { createRoot } from "react-dom/client";
import "@purplestar/tokens/css/${theme}.css";
import "@purplestar/a2ui-react/styles.css";
import "./app.css";
import { App } from "./App.js";

createRoot(document.getElementById("root")!).render(<App />);
`;

const APP_TSX = `import { useMemo, useState } from "react";
import { createRenderer } from "@purplestar/a2ui-react";
import { SURFACES, THEME, CATALOGS } from "./surfaces.js";
import { sendAction } from "./bff.js";

// One renderer for the app. Services send UI; this app decides layout, navigation and theme.
export function App() {
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const renderer = useMemo(() => createRenderer({
    theme: THEME,
    catalogs: CATALOGS,
    onAction: async (a) => {
      setError(null);
      if (a.name.startsWith("portal.")) return; // app-level navigation: handle here
      try { return (await sendAction(a)) as never; } catch (e) { setError((e as Error).message); }
    },
    onOutcome: (o) => console.info("outcome", o.type),
  }), []);

  async function openSurface(s: (typeof SURFACES)[number], context: Record<string, unknown>) {
    if (!s.openAction) return;
    setError(null);
    try {
      const res = await sendAction({ name: s.openAction, surfaceId: s.id, sourceComponentId: "app", timestamp: new Date().toISOString(), context });
      renderer.process(res as never);
      const created = res.messages.find((m) => m.createSurface)?.createSurface?.surfaceId;
      setOpen(created ?? null);
    } catch (e) { setError((e as Error).message); }
  }

  return (
    <main className="app">
      <h1>PurpleStar</h1>
      {SURFACES.filter((s) => s.openAction).map((s) => (
        <form key={s.id} className="open" onSubmit={(e) => { e.preventDefault(); openSurface(s, Object.fromEntries(new FormData(e.currentTarget)) as Record<string, unknown>); }}>
          <strong>{s.id}</strong>
          {Object.keys(s.inputs).map((k) => <label key={k}>{k} <input name={k} /></label>)}
          <button type="submit">Open</button>
        </form>
      ))}
      {error ? <p role="alert" className="error">{error}</p> : null}
      {open ? <renderer.Surface surfaceId={open} /> : null}
    </main>
  );
}
`;

const APP_CSS = `body { margin: 0; background: var(--ps-color-bg); color: var(--ps-color-text); font-family: var(--ps-font-family-base); }
.app { max-width: 960px; margin: 0 auto; padding: var(--ps-space-5); }
.open { display: flex; gap: var(--ps-space-3); align-items: center; margin-bottom: var(--ps-space-4); }
.open input { font: inherit; padding: var(--ps-space-2); border: 1px solid var(--ps-color-border); border-radius: var(--ps-radius-sm); }
.open button { font: inherit; padding: var(--ps-space-2) var(--ps-space-4); background: var(--ps-color-accent); color: var(--ps-color-accent-contrast); border: 0; border-radius: var(--ps-radius-sm); }
.error { color: var(--ps-color-danger); }
`;

function readme(appName: string, platform: string, r: Resolved) {
  return `# ${appName}

Scaffolded by Almanac (\`scaffold_app\`). Services: ${r.services.map((s) => s.id).join(", ")}.

## Credentials (never print or commit them)
1. Create a sandbox app with the MCP tool \`create_sandbox_app\` (or \`POST ${platform}/api/v1/sandbox-apps\` with your builder key).
2. Store both values as Worker secrets. Write each to a private temp file and pipe it in, so the value is never echoed:

   \`\`\`sh
   npx wrangler secret put APP_CLIENT_ID < .client-id && rm .client-id
   npx wrangler secret put APP_CLIENT_SECRET < .client-secret && rm .client-secret
   \`\`\`
   For \`wrangler dev\`, put them in \`.dev.vars\` (gitignored).

## Install, build and deploy
Almanac serves its packages only to a caller with a credential. \`.npmrc\` sends \`ALMANAC_TOKEN\` to Almanac's tarball
URLs (and nowhere else). Use the app's client secret, or your builder key; read it from a file, never echo it:

\`\`\`sh
export ALMANAC_TOKEN="$(sed -n 's/^APP_CLIENT_SECRET=//p' .dev.vars)"
npm install
npm run build
npx wrangler deploy
\`\`\`
In CI (for example Workers Builds), store the client secret as a build secret named \`ALMANAC_TOKEN\`. Every download
is written to Almanac's audit log under the app's name.

## Rules
- The browser calls only \`/bff/*\`. Service URLs, tokens and secrets stay in the Worker.
- Persona comes from your client's token. Never send it as a header.
- Theme with \`@purplestar/tokens\` CSS variables only.
- Validate with the MCP tool \`validate_app\`, then call \`register_app\`.
`;
}
