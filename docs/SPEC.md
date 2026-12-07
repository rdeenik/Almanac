# Build: Almanac, the PurpleStar service registry, plus demo services and portals (Cloudflare)

You are building a working prototype in this repo, end to end, and deploying it to my Cloudflare account. This prompt is the full spec. Everything runs on **Cloudflare Workers, free plan**, reachable over the public internet so any Claude instance (Claude Code, the Claude API, claude.ai) can use it.

Before you write any code:
1. Save this whole prompt as `docs/SPEC.md`.
2. Write a short `CLAUDE.md` at the root with the architecture, the ground rules below, the security model summary, the repo layout and the commands. Every later session should read it first.
3. Write the two skills in Appendix A and B to `skills/` exactly as given.

Work through the phases in order. After each phase, run the checks for that phase, commit, push, and give me a short status (what works, what's next, any decision you made). Keep going unless a phase ends with a **HUMAN STEP**. Then stop and tell me exactly what to do, click by click.

---

## 1. What we're building

**Almanac** is the single place where PurpleStar services are discovered and documented, for every protocol they offer. In this prototype, services expose UI through **A2UI** (fully supported). The manifest also describes **API (OpenAPI)**, **MCP** and **A2A** interfaces, so those can be listed now and supported more deeply later.

- Independent **services** expose UI as A2UI surfaces (JSON built from catalog components).
- **Portals** render those surfaces natively in their own theme.
- **Almanac** is the registry where apps and agents discover services, resolve component versions, validate their work and get credentials, through REST, MCP and two skills. It is also the token issuer for the prototype.

Four demo moments must work live from public URLs:
1. **Same quote, two portals.** Quote `Q-1042` open in the partner portal and the seller portal at once. Same data, different style. The seller sees margin and discount. The partner sees partner price only.
2. **Chat to quote.** In the seller portal's chat panel, typing "Size 350 TB for VMware, 3 years" gets text plus an inline option table and buttons. "Create quote" creates a real quote in the quote service and offers "Open quote", which opens the GUI flow at step 2.
3. **Ship once.** A change to the quote service alone (a "Power and space" estimate row) appears in both portals on reload, with no portal deploy.
4. **Same component, any producer.** The option table in chat and the one in the quote flow are the same catalog component.

Plus a fifth moment that proves the platform:

5. **An agent builds an app from the skill alone.** A customer portal, built in a separate Claude Code session using only the app builder skill, the Almanac MCP URL and a builder key, renders the quote surface for the customer persona.

**Non-goals:** real end-user login, Salesforce, persistence beyond a demo, production hardening. An LLM is optional and off by default.

## 2. Ground rules (put these in CLAUDE.md)

- **Services own logic, portals own style.** Pricing, discounts, margin, eligibility and permissions live only in services. No portal or Almanac code contains pricing rules.
- **Identity comes from a verified token, never from a header the caller sets.** Services derive the caller and persona only from a signed access token (section 3). Any persona header is ignored.
- **Permissions are enforced in the service.** Fields a persona can't see are removed from the payload before sending, never hidden by the portal.
- **Browsers never hold secrets or call services directly.** Each portal has its own Worker backend that holds its credentials and talks to services.
- **Services emit outcomes, never navigate.** For example `quote.created` with an ID, or `portal.openQuote`. The portal decides what happens next.
- **No styling in payloads.** Portals theme everything with tokens. No raw hex colors in component code.
- **The catalog is a contract.** Catalog IDs are permanent URIs with the major version in the path. Minor versions only add. Published versions of catalogs, packages and service manifests never change. Publishing the same version with different content fails.
- **Almanac is used at build time, plus one runtime job.** Apps use Almanac while being built. At runtime they call services directly, with renderer, catalogs and tokens bundled. The one runtime dependency is token issuance. Services verify tokens offline against cached signing keys, and portals cache tokens until shortly before they expire, so an Almanac outage only blocks new tokens.
- **Secrets never appear in chat, code, logs, commits, payloads or tool output shown to me.** Ask me to set them as Cloudflare secrets or Workers Builds variables. When a tool returns a one-time secret, pipe it straight into `wrangler secret put` without printing it.
- **Verify before coding.** Check the A2UI message types, catalog schema fields (`catalogId`, `protocolVersion`, components, functions) and the `@a2ui/react` and `@a2ui/web_core` APIs against a2ui.org ("Defining a catalog", "Client integration", the spec) and the package typings. Don't invent message or field names. Target **A2UI v1.0** if the published packages support it (`@a2ui/web_core/v1_0`). If they don't, use the newest version they do support and tell me. If the official React renderer can't do something, add a thin adapter in `packages/a2ui-react`, keeping the wire format pure A2UI.

## 3. Security model

The goal is real protection with **no interactive login anywhere except the admin pages**. Agents, services, portals and builders all authenticate with credentials and short-lived tokens.

### Principals and credentials

| Principal | Credential | Prefix | Issued by | Used for |
|---|---|---|---|---|
| Admin (a person) | Cloudflare Access login, allowlisted email | none | Cloudflare | Admin pages only |
| Builder (a person and their agents) | Builder key | `bld_` | Admin, in the admin pages | Almanac write tools (create sandbox apps, register apps), higher rate limits |
| App (a portal or any consumer) | Client ID plus client secret | `app_` | Admin, or self-service in sandbox with a builder key | Exchanged for access tokens to call services |
| Service | Registration key, plus its own client ID and secret | `svc_` | Admin, when the service is created | Registering versions, and calling other services |

All secrets are 32 random bytes, base64url, with the prefix. They're shown **once**. Almanac stores only a SHA-256 hash and the first 8 characters. Rotation issues a new secret and keeps the old one valid for 24 hours. Default expiry is 90 days for app and service credentials and 30 days for builder keys, with a warning 14 days ahead. Every use updates `last_used_at` and writes to the audit log by prefix.

### Access tokens

Almanac is the prototype's token issuer, using the OAuth 2.0 client credentials grant.

- `POST /oauth/token` with `grant_type=client_credentials`, client authentication by HTTP Basic, and `scope`.
- Returns a JWT signed with **ES256** (Web Crypto P-256), valid for **15 minutes**.
- Claims: `iss` (Almanac URL), `sub` (`app:<id>` or `svc:<id>`), `aud` (an array of the service IDs this client may call), `scope`, `persona`, `iat`, `exp`, `jti`, `kid` in the header.
- Signing keys: a private JWK in the secret `ALMANAC_SIGNING_KEY`, public keys at `/.well-known/jwks.json`, server metadata at `/.well-known/oauth-authorization-server`.
- Use the `jose` library, which runs on Workers.

**Personas are bound to the client, not chosen by the caller.** Each app registration has exactly one persona. The partner portal's client always gets `persona: partner`, the seller portal's always gets `seller`. A token can't be requested for another persona.

**Scopes** are declared per service in its manifest (for example `quote:read`, `quote:write`) and granted per app by an admin. Sandbox apps get read scopes and the `customer` persona only.

### How each hop is protected

| From | To | How |
|---|---|---|
| Browser | Its own portal | Cloudflare Access sign-in. The browser calls only `/bff/*` on its own origin. No token or secret reaches the browser |
| Portal backend | Service | The portal Worker gets a token with its client secret, caches it, and calls the service with `Authorization: Bearer`. Use a service binding for services in this account, and HTTPS for anything else |
| Agent service | Quote service | Service binding. The agent forwards the caller's token, which already lists `sales.quote` in its audience, so the quote service sees the original app and persona. Note in code that a real build uses token exchange (on-behalf-of) instead |
| Service | Almanac | Registration with the `svc_` key. Token verification uses cached JWKS, refreshed every 10 minutes or on an unknown `kid` |
| Builder's agent | Almanac MCP and REST | Everything needs a caller: a signed-in builder (MCP OAuth), a builder key, or (REST and downloads) an app's or service's credential. See SECURITY.md |
| Admin | Admin pages | Cloudflare Access, plus a JWT check and email allowlist in code |

Services **verify every request**: signature against Almanac's JWKS, `iss`, `exp`, that their own service ID is in `aud`, and that the needed scope is present. Missing or invalid tokens get 401. Wrong scope or persona gets 403. Services send **no CORS headers**, so browsers can't call them directly.

### What's public, and why

Almanac is reachable from the internet, but nothing on it is anonymous (decided 2026-12-01): site pages, REST, catalogs, packages, skills and schemas need a caller, and services serve their discovery files only to Almanac's discovery token. Open: `/health`, JWKS, OAuth metadata, `/oauth/token`, `/oauth/register`. Every download, API call, page view, MCP session and tool call, and token is audited (SECURITY.md, Audit log).

The MCP server is **not** public either: every MCP call needs a signed-in builder. MCP clients that support OAuth (Claude Code, claude.ai connectors and others) follow the `401` to Almanac's sign-in (Cloudflare Access email, then consent) and get an access token; agents without a browser send the builder key as a bearer header instead.

### Abuse protection

- Rate-limit by IP on public routes and by credential on authenticated ones (Workers rate limiting binding, or a D1 counter). Tighter limits on `/oauth/token` and write tools.
- Cap request bodies (256 KB) and validation work per request.
- Reject manifests and fetch targets that resolve to private address ranges.

### Path to production

Only the issuer changes. In production, tokens come from the corporate identity provider, and service-to-service authentication follows DTG's patterns (VPC Lattice service identity, and the delegated resource access proposal for acting on behalf of users). Services keep verifying JWTs against a configured issuer and JWKS URL, so moving off Almanac as issuer is a configuration change. Put the issuer URL and JWKS URL in service configuration from day one.

## 4. Stack and Cloudflare mapping

| Need | Use |
|---|---|
| Services, Almanac API, MCP, token endpoint | Workers, TypeScript, **Hono** |
| Portals and Almanac public pages | React + Vite + TypeScript, served as Workers static assets **with a Worker script** for `/bff/*` (portals) or the API (Almanac), SPA fallback for page routes |
| Quote data | **D1** database `quotes`, binding `QUOTES_DB` (owned by the quote service only) |
| Almanac registry data | **D1** database `almanac`, binding `DB`, migrations in `platform/migrations/` |
| Portal and agent calls to in-account services | **Service bindings** |
| Frozen catalogs, tarballs, skills | Committed files, served as static assets of the Almanac Worker |
| Admin login | **Cloudflare Access** (Zero Trust free plan) on a separate admin Worker |
| Service registration | A `register` script run after deploy (Workers have no startup hook) |
| Deploys | **Workers Builds** connected to the GitHub repo, one Worker per folder, deploy on push to `main` |
| MCP | Cloudflare `agents` package **`createMcpHandler`** (stateless, no Durable Objects). Verify the current API. Authenticate in the Worker, then pass identity through `authContext` so write tools register only for builder-key callers |
| Monorepo | npm workspaces |
| Validation | zod. For JSON Schema, `@cfworker/json-schema` or ajv **standalone precompiled** validators. Plain ajv compiles with `new Function`, which Workers block |
| Crypto | Web Crypto (`crypto.getRandomValues`, `crypto.subtle`), `jose` for JWTs |

**Why D1 for quotes, not KV.** KV's free plan allows 1,000 writes a day, which a few demo rehearsals would exhaust. D1's free plan allows 100,000 rows written and 5 million rows read a day.

**Worker to Worker calls.** A Worker fetching another Worker's `workers.dev` URL on the same account may fail. Use service bindings for every in-account hop (portals to services, agent to quote, Almanac to in-account services for manifest fetches and health checks). Keep an HTTPS path for services outside the account, and document which one each hop uses.

**No background timers.** Workers can't run code after a response finishes beyond `waitUntil`. Implement the "auto-approve after 2 seconds" rule lazily: store `submitted_at`, and when a quote is read with status `pending` and more than 2 seconds have passed, set it to `approved` in that read.

Keep platform specifics behind small interfaces (`quoteStore`, `quoteClient`, `registryDb`, `tokenVerifier`) with a Cloudflare implementation and an in-memory one for Node tests and local runs, so the same code also runs on Node if Cloudflare is ever not allowed.

**Free plan limits to respect:** 100,000 Worker requests a day, **10 ms CPU per request**, D1 limits above, 50 D1 queries per invocation. Measure the heaviest endpoints (registration validation, resolve, payload validation, token issuance). If any exceeds 10 ms CPU in practice, tell me. The fix is the $5 Workers Paid plan, not a redesign.

## 5. Names, IDs and URLs

| Thing | Value |
|---|---|
| Platform name | **Almanac** |
| Almanac public Worker | `almanac-registry`, so `PLATFORM_URL` = `https://almanac-registry.<sub>.workers.dev` |
| Almanac admin Worker | `almanac-admin` |
| Service IDs | `{domain}.{service}`: `sales.quote`, `sales.agent` |
| Service Workers | `sales-quote`, `sales-agent` |
| Portal Workers | `partner-portal`, `seller-portal`, `customer-portal` |
| App IDs | `portal.partner`, `portal.seller`, `portal.customer` |
| Service manifest | `/.well-known/service-manifest.json` on each service |
| Catalog ID | `{PLATFORM_URL}/a2ui/catalogs/<name>/v<major>/catalog.json` |

Catalog IDs contain the `workers.dev` host for now. Support `catalogAliases` in Almanac and the renderer from the start, so moving to a company domain later adds an alias instead of breaking every service and app.

## 6. Repo layout

```
almanac/
  CLAUDE.md
  package.json                # workspaces; dev, build, test, deploy, register, keys scripts
  docs/
    SPEC.md                   # this prompt
    DEMO.md                   # click-by-click script for the five moments
    SETUP.md                  # Cloudflare setup, URLs, secrets, human steps
    SECURITY.md               # principals, tokens, hops, what's public, rotation
  packages/
    contracts/                # action names, persona and scope types, zod schemas, shared IDs, token claim types
    auth/                     # token issue (Almanac only) and verify (everyone), JWKS cache, secret hashing
    tokens/                   # @purplestar/tokens: DTCG token files -> CSS variables per theme
    catalogs/                 # catalog.json sources, schemas, parity tests
    a2ui-react/               # @purplestar/a2ui-react: createRenderer + custom components + UnknownComponent
  platform/
    api/                      # almanac-registry Worker: REST, MCP, OAuth token endpoint, JWKS, catalogs, packages, skills, pages
    admin/                    # almanac-admin Worker behind Cloudflare Access, same D1 database
    web/                      # Vite React pages for the public Almanac site
    migrations/               # D1 SQL migrations
  services/
    quote-service/            # sales-quote Worker, D1 quotes
    agent-service/            # sales-agent Worker, service binding QUOTE_SERVICE
  portals/
    partner-portal/           # theme helix, persona partner
    seller-portal/            # theme daylight (dark mode: dusk), persona seller
    customer-portal/          # theme classic, built in phase 9 from the skill only
  a2ui/catalogs/              # published catalog versions, frozen, served as-is
  published/                  # published package tarballs, frozen, served as-is
  schemas/
    service-manifest.schema.json
  skills/
    build-with-purplestar-services/SKILL.md
    publish-a-purplestar-service/SKILL.md
  scripts/
    release.ts                # build, pack, copy to published/, refuse overwrites
    register.ts               # post-deploy service registration
    generate-signing-key.ts   # creates the ES256 key and pipes it to `wrangler secret put`, never prints it
```

Partner and seller portals consume `@purplestar/a2ui-react` and `@purplestar/tokens` as workspace packages for speed. The customer portal must install them from Almanac's tarball URLs, exactly as an external app would.

`npm run dev` brings up both services, both portals and Almanac locally with `wrangler dev` and Vite, with no cloud account needed (local D1 via Miniflare, a local signing key generated on first run and kept out of git).

## 7. Shared packages

### Contracts (`packages/contracts`)
- **Persona:** `partner | seller | customer`. Carried only in the access token's `persona` claim.
- **Scopes:** `quote:read`, `quote:write`, `agent:chat`.
- **Shared IDs:** `opportunityId` (for example `006-8KX2`), `quoteId` (for example `Q-1042`).
- **Action names** (named intents, never URLs):
  - Quote service: `quote.open`, `quote.setCapacity`, `quote.setTerm`, `quote.setWorkload`, `quote.setOptions`, `quote.nextStep`, `quote.prevStep`, `quote.submit`
  - Agent service: `agent.selectOption`, `agent.createQuote`
  - Portal-handled outcome: `portal.openQuote` with `{ quoteId, step }`
- **Outcomes:** `quote.created`, `quote.submitted`.
- Each action declares the scope it needs (`quote.open` needs `quote:read`, the rest of `quote.*` need `quote:write`).

### Auth (`packages/auth`)
- `verifyToken(request, { issuer, jwksUrl, audience, requiredScope })` returns the claims or a typed 401/403 error. Caches JWKS in memory and the Cache API.
- `issueToken(client, scope)`, used only by Almanac.
- `hashSecret`, `generateSecret(prefix)`.
- Unit tests for expired, wrong `aud`, wrong `iss`, unknown `kid`, missing scope and tampered signature.

### Catalogs (`packages/catalogs`, published to `a2ui/catalogs/`)
- **`core/v1` version 1.0.** The A2UI basic catalog components the platform supports, plus layout. Owned by the platform team.
- **`sales/v1` version 1.0:** `Stepper` (steps, current), `ChoicePicker` (label, options, bound value, multiple, action), `OptionTable` (bound rows, columns, bound current, selectable), `PriceSummary` (bound lines, emphasis).
- **`sales/v1` version 1.1:** adds `StatRow` (label, value, unit), used for "Power and space".
- Every component gets an `instructions` text for agents (when to use it, when not to). PurpleStar-specific data goes in `metadata.extensions`. Keys starting with `a2ui_` are reserved by A2UI.
- **Parity test:** compare catalog JSON with what `@purplestar/a2ui-react` implements (IDs, protocol version, component and function names, allowed children), not raw JSON strings.

### Tokens (`@purplestar/tokens`)
W3C DTCG token files, built to CSS variables per theme. Base PurpleStar tokens are locked. Tokens apps may change carry `$extensions.purplestar.customizable: true`. Tokens cover color, font family, radius, spacing and density. Nothing else differs between portals' rendering code.
- `helix` (partner portal): light, teal accent, soft 8px corners, roomy spacing.
- `command-center`: dark, amber accent, 3px corners, dense spacing (no longer used by a portal; kept for compatibility).
- `daylight` (seller portal): soft lavender ground, white cards, deep violet primary, Manrope headings, 14px card corners, 38px rows. Declares `dusk` as its dark variant.
- `dusk` (seller portal in dark mode): deep indigo, soft violet primary, mint and apricot accents. The build emits it for `.ps-theme-daylight` / `[data-ps-theme="daylight"]` under `:root[data-ps-scheme="dark"]` and under `prefers-color-scheme: dark` unless `:root[data-ps-scheme="light"]`, so the scheme switches in CSS and open surfaces keep their state. `portals/kit` `useColorScheme()` stores Auto/Light/Dark per device and sets `data-ps-scheme` on `<html>`.
- `classic` (customer portal): light, neutral, PurpleStar orange accent, 6px corners, medium density.

### Renderer (`@purplestar/a2ui-react`)
Peer-depends on `react`, `@a2ui/react`, `@a2ui/web_core`. Exports `createRenderer({ catalogs, catalogAliases, theme, onAction })`, the custom components and an `UnknownComponent` fallback that renders a visible "Needs a newer catalog" placeholder instead of crashing. Declares coverage in `package.json` under `"a2ui": { "catalogs": { "<catalogId>": "<highest minor>" } }`.

### Release (`scripts/release.ts`)
Bumps versions, runs `npm pack`, copies tarballs to `published/<pkg>/<version>.tgz`, updates `published/<pkg>/index.json` (versions, catalog coverage, peer requirements), freezes catalog versions into `a2ui/catalogs/`, and **fails without changing any file** if a version already exists. Published files are committed.

## 8. Quote service (`services/quote-service`, Worker `sales-quote`)

Endpoints:
- `POST /a2ui` (token required): an open request with context, or a user action. Returns an array of A2UI server messages.
- `GET /.well-known/service-manifest.json` (public): the manifest (section 10).
- `GET /health` (public): `{ "ok": true, "version": "<semver>" }`, same version constant as the manifest.
- `GET /examples/<name>.json` (public): example payloads generated from the real code path, at least one per step, for each persona.
- `POST /quotes`, `GET /quotes/:id`, `POST /price-preview` (token required, service-to-service use).
- `POST /reset` (token with scope `quote:write` and an admin-only `demo:reset` scope): reseeds `Q-1042`.

One A2UI surface per quote (`quote-<quoteId>`) on catalog `sales/v2` 2.0, three steps, **1-based everywhere** (the `quote.open` context, `/view/step`, the stored quote and portal URLs `?step=1..3`; the Stepper binds to `/view/stepIndex`, its zero-based index). Since 2.2 the service composes the reference layout:
1. **Catalog.** Tabs (Product Catalog, Import from Sizer), a toolbar (search `Field`, cart `Badge`, Grid/List `ChoicePicker`) and a `280px 1fr` grid: a filter column (SKU type, family, capacity `Slider`, unit, line, generation) and the `ProductGrid` bound to all of them. The grid's `layout` is `formatString("${/ui/layout/0}")`, because the picker writes a one-element array.
2. **Configure.** A `minmax(0, 1fr) 380px` grid. Left: the product `Panel` (`ProductHeader` with spec tiles, capacity unit, workload, capacity slider, connectivity, DC power, adapter `DataTable`), a collapsible **Subscription** panel (level, site type, term, support tier, provider, partner support mode, non-returnable options) and a collapsible **Professional Services** panel (delivery owner and model, installation `OptionTable`). Right: "Sites" and a `SummaryCardList` with the appliance's grouped lines.
3. **Quote Builder.** Quote id with status, approval and "Primary" badges; **TCO** and **Documents** `Dialog`s; a form row (name, expiry date, billing frequency, opportunity, account); a persona `StatGrid`; the payment schedule with **Generate**; "Site 1"; a `Panel` with `ProductHeader` (meta line) and the full grouped line `DataTable`; the pricing disclaimer. Action bar: Exit, Back, Export (Create proposal), Save, **Submit Quote for Approval**. Status goes `draft` to `pending` and approves lazily 2 seconds later; the portal reloads the quote after `quote.submitted` to show it.

Breadcrumbs are Opportunities / `<opp id> · <opp name>` / quote name; Exit and the middle crumb send `portal.openOpportunity { opportunityId }`.

**Data model:** `/form` holds the inputs (client-owned, reseeded only on a step change or when the service normalised a value), `/ui` the catalog filters and view mode (never sent to the service), `/view` the service's persona-filtered display data. A step change replaces the components; a field change returns data-only updates, so the page doesn't jump. The fields, their values, defaults and step grouping are defined once in `@purplestar/contracts` (`quoting.ts`: `FIELDS`, `fieldComponent`, `parseFieldValue`), so the chat wizard builds the same inputs.

**Pricing (illustrative, label it so in the UI):** list rate per TB per month is 16 at 12 months, 14 at 36 and 12.5 at 60, times the product's rate factor. 10% volume break at 500 TB and above (the contractual discount). Net and partner price is 70% of the discounted list (a 30% additional discount). Margin, sellers only: `max(30, 44 - floor(TB / 100))` percent. The Quote Builder's lines allocate the same totals (hardware 34%, subscription 56%, services 10%). The **customer price** is the partner unit price plus an illustrative 10% partner margin, rounded per unit and summed in cents. The pure pricing functions live in the quote service, never in a portal or in contracts. The agent gets prices from `POST /price-preview`.

**Persona rules, enforced here from the token's persona:** sellers see list, contractual, additional and total discount, net, credits and seller margin; partners see list and the partner price only (no margin or discount anywhere in the payload); customers see list and the customer price (never the partner price, margin or discount). Callers with only `quote:read` get a locked surface without edit actions, Save or Submit. Edits are rejected once status isn't `draft`.

**TCO dialog (since 2.2):** on step 3 the quote service asks `sales.tco` for ready-made parts over the `TCO_SERVICE` binding (`POST /elements`), forwarding the caller's token (so the caller's own `tco:read` is checked) and sending the caller's own total. Which parts each persona gets is the quote service's decision: partners picker and chart, sellers picker and table, customers chart and table (the TCO service also refuses the picker to customers). The picker sends `quote.setCompetitor` (needs `quote:read`; a writer's choice is kept on the draft), and the quote service returns the refreshed parts. If the TCO service fails, the dialog says "TCO estimate unavailable right now." and the quote still works.

**TCO chart decision:** the chart is an A2UI `Image` whose `url` is bound to an **SVG `data:` URI** in the data model (`/tco/chart`), not an image URL. The browser fetches nothing, so no service URL reaches it and the BFF needs no image route. Custom properties can't cross an `<img>` boundary, so the TCO service bakes the look in from `@purplestar/tokens`' generated chart themes; the quote service names the theme by id from the persona (partner `helix`, seller `daylight`, customer `proposal`). A baked image can't follow the seller's dark mode, so in Dusk the TCO chart keeps its Daylight colors and the TCO service checks it against the token whitelist. The payload carries no CSS, and the SVG has no scripts or external references.

**Data:** D1 table `quotes` (id, opportunity_id, data JSON, status, submitted_at, updated_at). The configuration fields added in 2.2 (capacity unit, subscription level, site type, support tier, provider, support mode, delivery owner and model, installation, billing frequency, expiry, schedule flag, TCO competitor) live in the `data` JSON column, so no schema migration is needed; rows written before 2.2 get defaults on read and have their 0-based step converted (marked by `v: 2`). Seed `Q-1042` on first read if missing.

**Feature flag for moment 3:** `FEATURE_POWER_SPACE` adds a "Power and space" panel with a `StatRow` (kW and rack units derived from capacity) to step 2 and bumps the version (2.2.0 to 2.3.0).

## 9. Agent service (`services/agent-service`, Worker `sales-agent`)

Same `POST /a2ui` endpoint (token with `agent:chat`), also accepting chat text (or `POST /chat`, whichever fits A2UI transport guidance best). Same public manifest, health and examples endpoints.

- **A guided quote wizard in the chat (since 2.1).** Steps: opportunity, catalog, product, subscription, services, summary, then create. Every step is a new chat message (a new surface) built from the **same field definitions** as the quote flow (`@purplestar/contracts` `quoting.ts`), bound to one `/cfg` object with the quote flow's `/form` shape. Every step button sends `agent.goto { to, cfg }` with the whole `/cfg`; fields have no per-field actions in chat. "Use defaults and review" jumps to the summary. `completeCfg` validates and completes the configuration on every step.
- **Default mode `scripted`, $0.** Regex and keyword parsing only **prefills** `/cfg` (capacity onto the 25 TB slider, workload, term, connectivity, DC power). The opportunity is always asked unless the text names one ("for Contoso" or "006-4MT9"). "Compare terms for 500 TB" returns the term `OptionTable` with **Quote this**, which starts the wizard with that capacity and term. Anything else gets a short help message.
- **Prices come from the quote service**, persona-filtered, with the caller's token over the `QUOTE_SERVICE` binding: `POST /preview` (summary stats and catalog cards for an unsaved configuration) and `POST /price-preview` (term rows). The agent has no pricing rules.
- **On `agent.createQuote { cfg }`:** calls `POST /quotes` with the full configuration, reports `quote.created` (the portals refresh their lists) and answers "Created Q-xxxx for <account> ..." with **Open quote** (`portal.openQuote { quoteId, step: 3 }`). Surfaces from 2.0 (flat `capacityTb`, `termMonths`) still work.
- **Optional mode `llm`:** behind `AGENT_MODE=llm` and an API key secret. The model only extracts the same intent (validated with zod), which is mapped onto the prefill; rendering stays deterministic. Off by default.

## 10. Portals

Partner and seller share one React app structure and differ only in tokens, copy, density and their credentials.
- **Routes:** `/` opportunity list (three seeded opportunities, one with `Q-1042`), `/quote/:quoteId` hosting the quote surface, plus a chat side panel hosting the agent.
- **Backend for frontend (`/bff/*`).** The portal's Worker holds `APP_CLIENT_ID` and `APP_CLIENT_SECRET` as secrets, gets and caches tokens from Almanac, and forwards `/bff/a2ui/<serviceId>` to the right service through its service binding. It maps action prefixes to services (`quote.*` to `sales.quote`, `agent.*` to `sales.agent`). `portal.*` actions are handled in the browser.
- The browser bundle contains no URLs of services, no tokens and no secrets.
- Persona badge (read from the token claims the BFF reports, not configured in the browser). Catalog and renderer version badge in the footer.

## 11. Almanac (`platform/api` and `platform/admin`)

### Public routes (`platform/api`, Worker `almanac-registry`)
| Path | Purpose |
|---|---|
| `/` | Overview and getting started for app builders and service teams |
| `/services`, `/services/:id` | List and detail across all interfaces: versions, surfaces, actions, scopes, health, consumers |
| `/apps` | The organisation's apps (portals): persona, services used, and an **Open app** link that opens the app in a new tab (`target="_blank" rel="noopener noreferrer"`). Sandbox and suspended apps are not listed |
| `/components` | Gallery of every catalog component in every theme, with sample data |
| `/design` | Tokens, themes, which tokens are customizable |
| `/packages` | Packages, versions, catalog coverage |
| `/skills` | Download both skills, with change notes |
| `/a2ui/catalogs/:name/v:major/catalog.json` | Latest minor of a major (this URL is the catalog ID) |
| `/a2ui/catalogs/:name/v:major/:version/catalog.json` | One frozen version |
| `/packages/:pkg/:version.tgz`, `/packages/:pkg/index.json` | Frozen tarballs and index |
| `/skills/:name/SKILL.md`, `/skills/:name.zip` | Skills with `{{PLATFORM_URL}}` replaced by the public URL at request time |
| `/schemas/service/v1.json` | Service manifest schema |
| `/oauth/token` | Client credentials token endpoint |
| `/.well-known/jwks.json`, `/.well-known/oauth-authorization-server` | Signing keys and issuer metadata |
| `/api/v1/*` | REST API |
| `/mcp` | MCP server |

### Interfaces and support levels

Each service manifest lists one or more interfaces. Almanac supports each at a level.

| Interface | Descriptor | Level in this prototype |
|---|---|---|
| `a2ui` | Endpoint, catalogs, surfaces, actions, scopes | **Validated.** Catalog checks, example validation, resolve |
| `api` | OpenAPI 3.x URL | **Documented.** Fetch and parse, render docs on the service page, index operations for search |
| `mcp` | Endpoint, transport, tool list | **Listed.** Store and show. Call `tools/list` only if the server is public |
| `a2a` | Agent card URL | **Listed.** Fetch and show the card's skills |

Search indexes surfaces, actions, OpenAPI operations, MCP tools and A2A skills together, so one query finds a capability whatever protocol offers it.

### Data model (D1 `almanac`)
- `services`: id, name, domain, owner_team, contact_email, allowed_host, status (active, suspended), created_at
- `service_versions`: service_id, version, manifest (JSON text), manifest_sha256, status (active, deprecated, rejected), replacement, validation_report, registered_at
- `service_interfaces`: service_id, version, type, descriptor_url, level, last_checked, ok
- `service_health`: service_id, version, checked_at, ok, latency_ms, error
- `clients`: id (app or service ID), type (app, service), persona, scopes, audiences, sandbox (bool), status, created_by, created_at
- `app_dependencies`: app_id, service_id, service_version_range, renderer_version, tokens_version, theme, updated_at
- `credentials`: id, type (builder, app, service_registration), subject_id, prefix, hash, created_by, created_at, expires_at, revoked_at, last_used_at
- `builders`: id, name, email, status, created_by, created_at
- `domains`: name, owner (admin-managed list of allowed service ID domains, seeded with `sales`)
- `audit_log`: at, actor (email or credential prefix), action, subject, details

Catalogs, packages, design tokens and skills are files in the repo, not rows.

### REST read (needs a caller: builder key, app or service credential, Almanac token, or a builder's Access session)
- `GET /api/v1/services?q=&persona=&interface=&catalog=`
- `GET /api/v1/services/:id` and `GET /api/v1/services/:id/versions/:version`
- `GET /api/v1/apps`: active non-sandbox apps with `id name persona url audiences dependencies` (no credentials)
- `GET /api/v1/catalogs`, `GET /api/v1/catalogs/:name`, `GET /api/v1/packages`
- `POST /api/v1/resolve` with `{ services: [{ id, version? }], theme? }`
- `POST /api/v1/validate/payload` with `{ catalogs: ["catalogId@version"], messages: [...] }`
- `POST /api/v1/validate/manifest` (dry run of registration)
- `POST /api/v1/validate/app`

### REST write (credential required, `Authorization: Bearer <secret>`)

`POST /api/v1/services/:id/versions` (service registration key), body `{ manifestUrl }`:
1. Key matches `:id`, not revoked or expired.
2. `manifestUrl` is HTTPS on the service's allowed host and doesn't resolve to a private range. Fetch through the service binding map for in-account services, otherwise over HTTPS, with a 5 second timeout and 256 KB limit.
3. Validate against `schemas/service-manifest.schema.json`. `id` must equal `:id`. Scopes must use the service's own prefix.
4. Same version with identical content (compare `manifest_sha256`): return 200 with the existing report (idempotent). Different content: reject.
5. Reject if not higher than the latest active version, unless flagged as a patch to an older line.
6. For `a2ui`: each required catalog exists at the required minimum version, and every example payload validates.
7. For `api`, `mcp`, `a2a`: fetch and check each descriptor at its support level. Problems are warnings, not rejections, in this prototype.
8. Health URL responds.
9. Store, set status, return `{ accepted, errors[], warnings[], compatibleRenderers[] }`.

Also:
- `PATCH /api/v1/services/:id/versions/:version` (service key, only `{ status: "deprecated", replacement }`).
- `POST /api/v1/sandbox-apps` (builder key): creates an app client with `sandbox: true`, persona `customer`, read scopes only, audience limited to services that allow sandbox clients, 14-day expiry. Returns the client ID and secret **once**.
- `PUT /api/v1/apps/:id/dependencies` (the app's own client credentials via a token, or a builder key that created it).

### Resolve
1. Per service, the requested version or the latest active.
2. For `a2ui` interfaces, collect required catalogs and minimum versions.
3. Pick the highest `@purplestar/a2ui-react` whose coverage includes every required catalog at the same major and an equal or higher minor.
4. Pick the `@purplestar/tokens` version that satisfies the renderer's peer range.
5. Return exact tarball URLs, a ready `npm install` command, the renderer setup snippet (catalogs and theme), service endpoints, the scopes each service needs and the token endpoint.
6. For other interfaces, return connection details and documentation links.
7. If nothing fits, return the conflict plainly with options, for example "sales.quote 3.x needs sales/v2, but sales.proposal 1.x only supports sales/v1".

### MCP (`/mcp`, Streamable HTTP, stateless via `createMcpHandler`)

`/mcp` is an OAuth 2.1 protected resource (`@cloudflare/workers-oauth-provider` 1.2.4 wraps the registry Worker). Without a token it answers `401` with `resource_metadata` pointing to `/.well-known/oauth-protected-resource/mcp`. Endpoints: `/oauth/register` (dynamic client registration), `/oauth/authorize` (sign-in and consent; behind a Cloudflare Access application, and the Access email must belong to an active builder), `/oauth/token` (shared: `client_credentials` for apps goes to Almanac's own ES256 issuer, `authorization_code` and `refresh_token` to the provider). `/.well-known/oauth-authorization-server` lists both. Scope `almanac:build`; access tokens last 1 hour, refresh tokens 30 days; grants live hashed in the `OAUTH_KV` namespace. A `bld_` key is accepted as the bearer token instead (`resolveExternalToken`). The grant (or key) carries the builder ID into `authContext`; the handler checks the builder is still active on every call, so suspending a builder ends their sessions at once. Every tool is available to a signed-in builder.

| Tool | Needs | Input | Output |
|---|---|---|---|
| `search_services` | nothing | query, persona, interface | id, summary, latest version, interfaces, surfaces |
| `get_service` | nothing | id, version | manifest, examples, actions, scopes, outcomes, personas, health, owner |
| `get_catalog` | nothing | name, version | components, props, allowed children, instructions |
| `list_components` | nothing | catalog, theme | components, usage notes, gallery links |
| `get_design_tokens` | nothing | theme | tokens, values, which are customizable |
| `resolve` | nothing | services, theme | as REST resolve |
| `scaffold_app` | nothing | framework (react-vite), services, theme | a file set and commands, including the BFF Worker (remote MCP can't write to the agent's workspace) |
| `validate_payload` | nothing | catalogs, messages | errors |
| `validate_app` | nothing | package.json, used surfaces, token overrides, sample style rules, BFF config | findings by severity (raw hex, version ranges on platform packages, locked token overrides, hand-built catalog components, service URLs or secrets in the browser bundle) |
| `create_sandbox_app` | builder key | app name, services | client ID and secret, returned once, with the exact `wrangler secret put` commands to store them |
| `register_app` | builder key | app ID, dependencies | confirmation |

Serve both skills through the MCP Skills extension (SEP-2640, `io.modelcontextprotocol/skills`, from `@modelcontextprotocol/server/ext/skills`): `skills/list` and `skills/get` return each skill's frontmatter and files with SHA-256 digests, and the files are resources at `skill://build-with-purplestar-services/SKILL.md` and `skill://publish-a-purplestar-service/SKILL.md`, also listed in `resources/list` for clients without the extension. Cache hint: 5 minutes, `private`. Never log tool arguments or results that contain secrets.

### Admin (`platform/admin`, Worker `almanac-admin`, same D1)
- The whole admin hostname sits behind **Cloudflare Access** (enable Access on the Worker's `workers.dev` URL).
- In code, also verify the `Cf-Access-Jwt-Assertion` JWT (team JWKS and audience from vars) and check the email against the `ADMIN_EMAILS` secret (comma-separated, lowercased, trimmed). A non-allowlisted user gets a 403 page naming the signed-in account and who to contact.
- Local dev only: a `DEV_ADMIN_EMAIL` bypass that works only under `wrangler dev`, never when deployed. A test proves the bypass is inactive in a deployed configuration.
- Pages:
  - **Services.** Create with ID (domain from the allowed list), name, owning team, contact email and allowed host (such as `sales-quote.<sub>.workers.dev`). Creating a service issues its registration key and its own client credentials. Suspend.
  - **Apps.** Create with ID, persona, scopes and audiences, or promote a sandbox app (change persona and scopes). Issue, rotate, revoke client secrets.
  - **Builders.** Add a builder, issue, rotate, revoke builder keys.
  - **Audit log.** Every admin action and every credential use.
- Secrets are shown once with a copy button and the instruction to store them as a Cloudflare secret or a local environment variable.

### Manifest schema

Write `schemas/service-manifest.schema.json` to match this example, and use the same example in the service provider skill. A service lists only the interfaces it has.

```json
{
  "schemaVersion": "1",
  "id": "sales.quote",
  "name": "Quote builder",
  "version": "1.0.0",
  "description": "Multi-step quote building with persona-aware pricing.",
  "owner": { "team": "CPQ", "contact": "cpq-team@example.com" },
  "channel": "prod",
  "health": "https://sales-quote.<sub>.workers.dev/health",
  "personas": ["partner", "seller", "customer"],
  "auth": {
    "type": "oauth2-client-credentials",
    "issuer": "{PLATFORM_URL}",
    "tokenEndpoint": "{PLATFORM_URL}/oauth/token",
    "scopes": {
      "quote:read": "Open and view quotes",
      "quote:write": "Change and submit quotes"
    },
    "allowSandboxClients": true
  },
  "dataClassification": "illustrative",
  "deprecated": false,
  "interfaces": {
    "a2ui": {
      "endpoint": "https://sales-quote.<sub>.workers.dev/a2ui",
      "catalogs": [
        { "id": "{PLATFORM_URL}/a2ui/catalogs/core/v1/catalog.json", "minVersion": "1.0" },
        { "id": "{PLATFORM_URL}/a2ui/catalogs/sales/v1/catalog.json", "minVersion": "1.0" }
      ],
      "surfaces": [
        {
          "id": "quote.builder",
          "summary": "Three-step quote flow: configure, term and options, review and submit.",
          "inputs": { "opportunityId": "string", "quoteId": "string?" },
          "outcomes": ["quote.created", "quote.submitted"],
          "scopes": ["quote:read", "quote:write"],
          "examples": ["https://sales-quote.<sub>.workers.dev/examples/quote-builder-step1-partner.json"]
        }
      ],
      "actions": {
        "quote.open": "quote:read",
        "quote.setCapacity": "quote:write",
        "quote.setTerm": "quote:write",
        "quote.setWorkload": "quote:write",
        "quote.setOptions": "quote:write",
        "quote.nextStep": "quote:write",
        "quote.prevStep": "quote:write",
        "quote.submit": "quote:write"
      }
    },
    "api": { "openapi": "https://sales-quote.<sub>.workers.dev/openapi.json" }
  }
}
```

Other interfaces, when a service has them:

```json
"mcp": { "endpoint": "https://<host>/mcp", "transport": "streamable-http", "tools": ["quote_get", "quote_create"] },
"a2a": { "agentCard": "https://<host>/.well-known/agent-card.json" }
```

The quote service also serves a small `openapi.json` for its service-to-service endpoints, so the `api` level is exercised in the demo.

### Registration (`scripts/register.ts`)
Workers have no startup hook, so registration runs after deploy. Each service's Workers Builds deploy command is `npx wrangler deploy && npm run register -w <service>`. The script reads `ALMANAC_URL`, `ALMANAC_SERVICE_ID`, `ALMANAC_REGISTRATION_KEY` and `PUBLIC_URL` from build variables, checks whether the version exists, registers if not, and prints the report. It never logs the key or the `Authorization` header. A failed registration fails loudly in the build log but never takes the service down. Also runnable locally against `wrangler dev`.

## 12. Phases

**Phase 0. Setup and verification.**
Check the A2UI spec and package APIs (section 2), `createMcpHandler` and `jose` on Workers, and write what you found into `docs/SPEC.md` under "Verified API notes". Scaffold the workspaces, `npm run dev`, lint and test. Check: `npm run dev` starts empty Workers and portals locally.

**Phase 1. Contracts, auth, tokens, catalogs, renderer.**
Plus a local catalog preview page rendering every component in all three themes, the parity test and the auth unit tests. Check: preview shows each component in each theme; an unknown component shows the placeholder; every token test case in section 7 passes.

**Phase 2. Almanac token endpoint and minimal admin, local.**
Clients table, `/oauth/token`, JWKS, and enough of the admin to create clients under the dev bypass. Check: a client gets a token with its fixed persona; a request for another persona is refused.

**Phase 3. Quote service and partner portal with BFF, local.**
All three steps working. Check: partner payload has no margin or discount fields (inspect the BFF response, not the screen); edits are rejected after submit; a request without a token gets 401; a forged `X-Demo-Persona: seller` header changes nothing; the browser bundle contains no service URL or secret.

**Phase 4. Seller portal.**
Should need only tokens, copy, density and its own credentials. Check: same quote, same quantities and prices in both portals, margin only in seller; no portal source file contains pricing logic or the words "margin" or "discount" outside generic rendering.

**Phase 5. Agent service, scripted.**
Chat panel and create-quote flow. Check: the chat option table and the quote flow option table are the same component; a chat-created quote opens at step 2 with the chosen capacity and term; the quote service sees the seller app as the caller.

**Phase 6. Almanac registry: catalogs and packages serving, release script, REST read, validation, resolve, interfaces, public pages.**
Check: re-running release for an existing version fails without changing any file; resolve for two services needing different catalog majors returns a readable conflict (use a fixture); validate/payload catches a component outside the declared catalogs; the quote service's OpenAPI operations show on its page and in search.

**Phase 7. Registration, builder keys, sandbox apps, MCP, skill serving.**
Check: a registration key for `sales.quote` can't register `sales.agent`; identical re-registration returns the original report, changed content is rejected; a manifest on another host is rejected; MCP without a key lists only read tools, with a builder key lists write tools too; a sandbox app can't get the seller persona or write scopes; MCP tools answer from a local client (for example the MCP inspector).

**Phase 8. Admin Worker complete.**
Access JWT check, allowlist, services, apps, builders, key issue, rotate and revoke, audit log. Check locally with the dev bypass, plus unit tests showing a missing or invalid Access JWT gets 403 and the bypass is off when deployed.

**Phase 9. Deploy. HUMAN STEP.**
Write `docs/SETUP.md` and `docs/SECURITY.md`, then stop and give me exact steps for:
- creating the two D1 databases (wrangler commands if I run them, or dashboard clicks) and where to put the IDs;
- generating the signing key with `npm run keys:generate`, which stores it with `wrangler secret put` without printing it;
- connecting each Worker folder to Workers Builds (root directory, build command, deploy command);
- the build variables and secrets per Worker (names only, I set the values);
- enabling Cloudflare Access on the admin Worker and setting `ADMIN_EMAILS`;
- in the admin: creating `sales.quote` and `sales.agent` and storing their registration keys as build secrets; creating `portal.partner` (persona partner) and `portal.seller` (persona seller) and storing their client credentials as Worker secrets; adding me as a builder and storing my builder key as a local environment variable.

If you can reach the Cloudflare API from your environment with a token I provide as an environment secret, you may run wrangler yourself, but never ask me to paste a token into chat. After I confirm, verify all public URLs, run the migrations, confirm both services registered and show as healthy on `/services`, and run the security checks from section 14 against the live URLs.

**Phase 10. Prove the platform. Separate session.**
Tell me to start a **new** Claude Code session in an empty folder, with the Almanac MCP server added using my builder key from the environment, for example `claude mcp add --transport http almanac {PLATFORM_URL}/mcp --header "Authorization: Bearer $ALMANAC_BUILDER_KEY"` (verify the current syntax). Give me the one-line prompt to use: "Build a customer portal that lets a customer open and review quote Q-1042, using PurpleStar services". That session must discover, resolve, install from tarball URLs, scaffold with a BFF, create a sandbox app, store its credentials as secrets without printing them, validate and register. Check: the customer sees list and net price only, and the app keeps rendering existing quotes with the Almanac public Worker disabled while its cached token is valid.

**Phase 11. Demo polish.**
Reset button (admin scope), the power and space flag, `npm run deploy:quote` for moment 3, and `docs/DEMO.md` with all five moments as click-by-click steps including which URL to open in which window.

## 13. Later, not now
SSO for Almanac reads, OAuth authorization flow so claude.ai connectors can use write tools (`@cloudflare/workers-oauth-provider`), the corporate identity provider as token issuer, real end-user login with on-behalf-of tokens, a real npm registry instead of tarballs, a company domain for catalog URLs (through `catalogAliases`), domain-owned extension catalogs, deeper `mcp` and `a2a` support (validation, tool search), automated upgrade PRs for registered apps, scheduled health checks (a Cron Trigger).

## 14. Final acceptance checks
**Demo**
- Same quote ID, identical quantities and prices in partner and seller portals; margin only in seller, verified in the payload.
- No portal source contains pricing logic.
- Turning on power and space and redeploying only the quote service changes both portals.
- Chat-created quotes open at step 2 with the chosen capacity and term.
- Unknown components render the placeholder.
- `npm run dev` runs everything locally with no cloud account.
- An agent with only the app builder skill, the MCP URL and a builder key builds a working app; an agent with only the service provider skill and a registration key can register a service.
- With Almanac stopped, built apps keep rendering while their tokens are valid, and services keep verifying tokens from cached keys.

**Security**
- A service request with no token, an expired token, a tampered token or a token for another audience is rejected.
- A forged persona header has no effect.
- The partner app can't obtain a seller token, and a sandbox app can't obtain write scopes or a non-customer persona.
- Services send no CORS headers, and the portal browser bundles contain no service URLs, tokens or secrets.
- MCP without a builder key exposes only read tools.
- Non-allowlisted users can't open admin pages or call admin APIs, and the dev bypass is off when deployed.
- Search the repo, build logs and Worker logs for every secret prefix (`bld_`, `app_`, `svc_`) and the signing key. None appear.

---

## Appendix A. `skills/build-with-purplestar-services/SKILL.md`

~~~~markdown
---
name: build-with-purplestar-services
description: Use when building or changing an app that should show PurpleStar capabilities such as quoting, sizing or proposals, or when asked to use PurpleStar services, components or the PurpleStar design system. Covers discovering services in Almanac, installing the right component versions, getting credentials, rendering service surfaces safely, theming and registering the app.
metadata:
  version: "2.0.0"
  platform: "{{PLATFORM_URL}}"
---

# Building apps on PurpleStar services with Almanac

Almanac at `{{PLATFORM_URL}}` is where PurpleStar services are discovered and documented. Services expose UI as **A2UI surfaces**: the service sends a JSON description of a screen, and your app draws it with the PurpleStar component library in its own theme. The service owns logic, pricing and permissions. Your app owns layout, navigation, theme and the flow between services.

You use Almanac while you build. At runtime your app calls services directly, with one exception: it gets short-lived access tokens from Almanac's token endpoint.

## Ground rules

- **Never rebuild what a service provides.** If a registered service offers a surface for the job, render that surface. Don't recreate its screens, rules or prices.
- **Never put service logic in the app.** No pricing, discount, margin, eligibility or permission rules in app code.
- **Never put secrets, tokens or service URLs in the browser.** Your app gets a small backend (a "backend for frontend", BFF) that holds the credentials and calls services. The browser only calls your own backend.
- **Use only catalog components for service UI.** For app-only UI, use the components and tokens from `@purplestar/a2ui-react` and `@purplestar/tokens`.
- **Style only with tokens.** No raw hex colors, no CSS overrides on catalog components. Change only tokens marked customizable.
- **Pin exact versions** from `resolve`. Don't fetch catalogs or tokens at runtime. Bundle them.
- **Never print a secret.** Not in chat, code, logs, commits or command output. When a tool returns one, store it with `wrangler secret put` straight away.

## Setup

1. Connect the MCP server at `{{PLATFORM_URL}}/mcp` (Streamable HTTP). If the environment variable `ALMANAC_BUILDER_KEY` is set, send it as `Authorization: Bearer` on the connection. Without it you get the read tools only, which is enough to discover, resolve and validate.
2. If MCP isn't available, use the REST endpoints at the end of this file. They return the same data.
3. To create app credentials, you need a **builder key**. If `ALMANAC_BUILDER_KEY` isn't set, stop at that step and ask the user to request a builder key from an Almanac admin and store it as that environment variable. Never ask them to paste it into chat.

## Workflow

### 1. Discover
Call `search_services` with the capability the user asked for, and the persona if known (partner, seller, customer). If nothing fits, tell the user which capability is missing rather than building it yourself.

### 2. Inspect
Call `get_service` for each candidate. Read its interfaces, surfaces, inputs, outcomes, actions, the scopes each action needs, personas and example payloads. Check the service supports the persona your app serves. If a service is deprecated, use its replacement.

### 3. Resolve versions
Call `resolve` with the chosen services and the theme (`helix`, `command-center`, `classic`, or ask the user). Use exactly what it returns.
- If it reports a conflict, show it to the user with the options it gives. Don't pick versions by hand.
- Run the install command it returns. Packages install from tarball URLs, for example `npm install {{PLATFORM_URL}}/packages/purplestar-a2ui-react/1.0.0.tgz`.

### 4. Scaffold
For a new app, call `scaffold_app` and write the files it returns. They include:
- **Renderer setup.** `createRenderer({ catalogs, theme, onAction })` with the catalog list from `resolve`.
- **BFF.** A Worker (or server) route `/bff/a2ui/<serviceId>` that gets a token from `{{PLATFORM_URL}}/oauth/token` with the app's client credentials, caches it until a minute before it expires, and forwards requests to the service with `Authorization: Bearer`. It maps action prefixes to services and turns errors into readable messages.
- **Theme.** The theme CSS from `@purplestar/tokens`.

### 5. Get credentials
Call `create_sandbox_app` (needs the builder key) with the app name and services. It returns a client ID and secret **once**, plus the exact commands to store them. Run those commands immediately so the values go straight into the app's secrets (`APP_CLIENT_ID`, `APP_CLIENT_SECRET`). Don't echo, log or repeat them.

Sandbox apps get the `customer` persona and read scopes only. If the app needs another persona or write access, tell the user an Almanac admin has to promote the app.

### 6. Add surfaces
For each surface, open it through the BFF with the inputs from its manifest (for example `opportunityId`, `quoteId`), send user actions through the BFF, and apply the messages the service returns.

**Handle outcomes in the app.** Services report outcomes such as `quote.created` with an ID. Your app decides what happens next. Services never navigate your app.

### 7. Theme
Use the theme `resolve` returned. To adjust it, call `get_design_tokens`, then override only tokens marked customizable, in one theme file.

### 8. Validate
Call `validate_app` with your `package.json`, the surfaces you use, your token overrides, a sample of your style rules and your BFF config. Fix every error. It flags secrets or service URLs in the browser bundle, so fix those first. Use `validate_payload` if a surface renders oddly.

### 9. Register
Call `register_app` with the app ID and your exact dependencies, so service owners can warn you before breaking changes. Re-register whenever dependencies change.

## Upgrading
Call `resolve` again. If versions changed, read the changes on `{{PLATFORM_URL}}/packages`, install, run `validate_app`, check each surface still renders, then re-register.

## When something goes wrong

| Symptom | Likely cause | What to do |
|---|---|---|
| "Needs a newer catalog" placeholder | The service sends a component your renderer version doesn't have | Run `resolve` again and upgrade |
| 401 from a service | Missing or expired token | Check the BFF gets and refreshes tokens, and the client secret is set |
| 403 from a service | Missing scope or persona | The app needs an admin to grant the scope or promote it |
| Prices or fields missing | Working as designed. Services remove fields the persona can't see | Don't add them back in the app |
| Service unreachable | The service is down | Show a clear retry message |

## REST fallback
- `GET {{PLATFORM_URL}}/api/v1/services?q=<text>&persona=<persona>`
- `GET {{PLATFORM_URL}}/api/v1/services/<id>`
- `GET {{PLATFORM_URL}}/api/v1/catalogs/<name>`
- `POST {{PLATFORM_URL}}/api/v1/resolve` with `{ "services": [{ "id": "sales.quote" }], "theme": "classic" }`
- `POST {{PLATFORM_URL}}/api/v1/validate/payload` and `/api/v1/validate/app`
- `POST {{PLATFORM_URL}}/api/v1/sandbox-apps` with `Authorization: Bearer $ALMANAC_BUILDER_KEY`
- `PUT {{PLATFORM_URL}}/api/v1/apps/<appId>/dependencies` with `Authorization: Bearer $ALMANAC_BUILDER_KEY`
- `POST {{PLATFORM_URL}}/oauth/token` (client credentials, HTTP Basic) for access tokens
~~~~

## Appendix B. `skills/publish-a-purplestar-service/SKILL.md`

~~~~markdown
---
name: publish-a-purplestar-service
description: Use when building or changing a service that should be discoverable in Almanac, the PurpleStar service registry, or when asked to expose UI through A2UI, document an API, MCP server or A2A agent, secure a service with Almanac tokens, or register, version or deprecate a service. Covers the manifest, interfaces, token verification, scopes, validation and registration with an admin-issued key.
metadata:
  version: "2.0.0"
  platform: "{{PLATFORM_URL}}"
---

# Publishing a service in Almanac

Almanac at `{{PLATFORM_URL}}` is where apps and agents discover PurpleStar services and read their documentation, for every protocol a service offers. A service lists its interfaces in one manifest: **A2UI** (UI surfaces), **API** (OpenAPI), **MCP** and **A2A**. List only what you have. One is enough to start.

For A2UI, your service describes its screens as JSON built only from Almanac catalog components. Apps render them in their own theme. Your service owns logic, rules, prices and permissions. It never sends HTML, code or styling.

## Ground rules

- **Verify every request.** Accept only valid Almanac access tokens. Take the caller and persona from the token, never from a header the caller sets.
- **Enforce permissions in the service.** Remove fields the persona can't see before sending. Check each action's scope.
- **Use only declared catalog components.** If you need a component that doesn't exist, ask the platform team. Don't invent one.
- **Emit outcomes, never navigate.** Report results such as `quote.created` with the ID.
- **No styling in payloads.**
- **Published versions never change.** To change anything in the manifest, bump the version.
- **Never print a secret.** Not in chat, code, logs, commits, payloads or command output.

## Step 1. Get your credentials (human step)

Check for these secrets (Workers Builds variables and Worker secrets, or your platform's secret store).

| Secret | Value | Used |
|---|---|---|
| `ALMANAC_URL` | `{{PLATFORM_URL}}` | Build and runtime |
| `ALMANAC_SERVICE_ID` | The ID the admin assigned, for example `sales.quote` | Build and runtime |
| `ALMANAC_REGISTRATION_KEY` | Starts with `svc_`, for registering versions | Build only |
| `SERVICE_CLIENT_ID`, `SERVICE_CLIENT_SECRET` | Only if your service calls other services | Runtime |
| `PUBLIC_URL` | The deployed host the admin registered | Build |

If any are missing, **stop and tell the user** exactly this.
1. Ask an Almanac admin to create the service, giving the service ID's domain and name, owning team, contact email and the service's public host.
2. The admin will show the registration key (and client credentials) once.
3. Store them as the secrets above. Never paste them into chat.

## Step 2. Verify tokens

On every protected request:
1. Read `Authorization: Bearer <token>`.
2. Verify the ES256 signature against `{{PLATFORM_URL}}/.well-known/jwks.json` (cache the keys, refresh on an unknown `kid` or every 10 minutes).
3. Check `iss` is `{{PLATFORM_URL}}`, `exp` is in the future, and your service ID is in `aud`.
4. Check the scope the action needs. Read the persona from the `persona` claim.
5. Return 401 for missing or invalid tokens, 403 for a missing scope or a persona you don't serve.

Send no CORS headers. Apps call you from their backend, never from a browser. Keep the issuer and JWKS URL in configuration, so moving to another issuer later is a config change.

If your service calls another service, get a token from `{{PLATFORM_URL}}/oauth/token` with your client credentials, or forward the caller's token when it already lists the other service in its audience.

## Step 3. Implement the endpoints

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /.well-known/service-manifest.json` | Public | Your manifest (step 4) |
| `GET /health` | Public | 200 with `{ "ok": true, "version": "<semver>" }` |
| `POST /a2ui` | Token | Open requests and user actions, returns A2UI server messages |
| `GET /examples/<name>.json` | Public | Example payloads listed in the manifest, one per surface and persona |
| `GET /openapi.json` | Public | If you list an `api` interface |

Notes.
- Call `get_catalog` on `{{PLATFORM_URL}}/mcp` or `GET {{PLATFORM_URL}}/api/v1/catalogs/<name>` for every component, its props and usage instructions. Follow the A2UI message format exactly.
- Name actions and scopes with your domain prefix (`quote.setTerm`, `quote:write`).
- Generate examples from the real code path, not by hand. Examples contain illustrative data only.

## Step 4. Write the manifest

Serve it at `/.well-known/service-manifest.json`. The schema is at `{{PLATFORM_URL}}/schemas/service/v1.json`.

```json
{
  "schemaVersion": "1",
  "id": "sales.quote",
  "name": "Quote builder",
  "version": "1.0.0",
  "description": "Multi-step quote building with persona-aware pricing.",
  "owner": { "team": "CPQ", "contact": "cpq-team@example.com" },
  "channel": "prod",
  "health": "https://sales-quote.<sub>.workers.dev/health",
  "personas": ["partner", "seller", "customer"],
  "auth": {
    "type": "oauth2-client-credentials",
    "issuer": "{{PLATFORM_URL}}",
    "tokenEndpoint": "{{PLATFORM_URL}}/oauth/token",
    "scopes": {
      "quote:read": "Open and view quotes",
      "quote:write": "Change and submit quotes"
    },
    "allowSandboxClients": true
  },
  "dataClassification": "illustrative",
  "deprecated": false,
  "interfaces": {
    "a2ui": {
      "endpoint": "https://sales-quote.<sub>.workers.dev/a2ui",
      "catalogs": [
        { "id": "{{PLATFORM_URL}}/a2ui/catalogs/core/v1/catalog.json", "minVersion": "1.0" },
        { "id": "{{PLATFORM_URL}}/a2ui/catalogs/sales/v1/catalog.json", "minVersion": "1.0" }
      ],
      "surfaces": [
        {
          "id": "quote.builder",
          "summary": "Three-step quote flow: configure, term and options, review and submit.",
          "inputs": { "opportunityId": "string", "quoteId": "string?" },
          "outcomes": ["quote.created", "quote.submitted"],
          "scopes": ["quote:read", "quote:write"],
          "examples": ["https://sales-quote.<sub>.workers.dev/examples/quote-builder-step1-partner.json"]
        }
      ],
      "actions": {
        "quote.open": "quote:read",
        "quote.setCapacity": "quote:write",
        "quote.submit": "quote:write"
      }
    },
    "api": { "openapi": "https://sales-quote.<sub>.workers.dev/openapi.json" }
  }
}
```

Other interfaces, when you have them:

```json
"mcp": { "endpoint": "https://<host>/mcp", "transport": "streamable-http", "tools": ["quote_get", "quote_create"] },
"a2a": { "agentCard": "https://<host>/.well-known/agent-card.json" }
```

Write summaries for an agent that has never seen your service: what it does, what it needs, what it reports back. Set `allowSandboxClients` to `false` if builders' sandbox apps shouldn't call you.

## Step 5. Version correctly

- **Major.** You removed or renamed a surface, action, input, outcome or scope, or raised a catalog major version.
- **Minor.** You added a surface, action, optional input, outcome, scope or interface, or raised a catalog minimum minor version.
- **Patch.** Fixes with no change to the contract.

Keep the version in one place and use it for the manifest and `/health`.

## Step 6. Validate before registering

1. `POST {{PLATFORM_URL}}/api/v1/validate/manifest` with your manifest and your registration key as the bearer.
2. `POST {{PLATFORM_URL}}/api/v1/validate/payload` with each example and your declared catalogs.
3. Fix every error. Treat warnings as errors unless the user says otherwise.

Add both checks to the service's test script.

## Step 7. Register

Register on every release, right after deploy, for example a deploy command of `npx wrangler deploy && npm run register`. Registration is idempotent.

```ts
// scripts/register.ts, run after deploy
const base = process.env.ALMANAC_URL!;
const id = process.env.ALMANAC_SERVICE_ID!;
const key = process.env.ALMANAC_REGISTRATION_KEY!;
const publicUrl = process.env.PUBLIC_URL!;
const version = SERVICE_VERSION; // the same constant /health returns

const existing = await fetch(`${base}/api/v1/services/${id}/versions/${version}`);
if (existing.status === 404) {
  const res = await fetch(`${base}/api/v1/services/${id}/versions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ manifestUrl: `${publicUrl}/.well-known/service-manifest.json` }),
  });
  const report = await res.json();
  if (!report.accepted) {
    console.error("Almanac registration rejected", report.errors);
    process.exitCode = 1;
  } else {
    console.log("Almanac registration accepted", version, report.warnings);
  }
}
```

Rules for this code.
- Never log the key, the `Authorization` header or the full request.
- A failed registration fails the build step loudly, but the deployed service keeps running.
- `PUBLIC_URL` must be the host the admin registered. Almanac rejects manifests from any other host.

Then confirm the service appears at `{{PLATFORM_URL}}/services/<id>` with the new version, every interface you listed, and a healthy status.

## Step 8. Deprecate safely

Publish a new version first, then mark the old one deprecated with `PATCH {{PLATFORM_URL}}/api/v1/services/<id>/versions/<version>` and `{ "status": "deprecated", "replacement": "<new version>" }`. Check the consumers listed on your service page and give them notice. Keep serving deprecated versions until their consumers have moved.

## When something goes wrong

| Almanac error | What to do |
|---|---|
| 401 or 403 on registration | The key is missing, revoked, expired or for another service ID. Ask the admin to check or rotate it |
| Manifest host not allowed | Your deployed host differs from the one the admin registered. Ask the admin to update it |
| Component not in declared catalogs | Use a catalog component, declare the catalog, or ask the platform team |
| Version exists with different content | Bump the version |
| Health check failed | Make `/health` return 200 quickly with the same version as the manifest |
| Interface warning | Almanac couldn't fetch or parse a descriptor (OpenAPI, agent card). Fix the URL or format |
~~~~

---

## Verified API notes (Phase 0, checked 2026-11-26 against the published packages)

Checked against the package typings and bundled JSON schemas in `@a2ui/web_core@0.16.1` and `@a2ui/react@0.16.1`, `agents@0.34.1`, `@modelcontextprotocol/server@2.4.0` and `jose@6`.

### A2UI: target **v1.0**
- `@a2ui/web_core` ships `./v1_0` (schemas, `CommonSchemas`, message zod schemas) and `./catalogs/basic/v1` (the v1.0 basic catalog). The root export of `@a2ui/react` is version-agnostic and renders v0.9, v0.9.1 and v1.0. `@a2ui/react/v0_9` only re-exports the root. **Decision: target v1.0.**
- **Agent → renderer messages** (each wrapped as `{ "version": "1.0", <type>: {...} }`): `createSurface { surfaceId, catalogId?, sendDataModel?, components?, dataModel?, metadata? }`, `updateComponents { surfaceId, components[] }`, `updateDataModel { surfaceId, path?, value? }`, `deleteSurface { surfaceId }`, `callRendererFunction`, `agentFunctionResponse`.
- **Renderer → agent messages:** `{ version: "1.0", action: { name, surfaceId, sourceComponentId, timestamp, context, userMessage?, metadata? } }`, plus `callAgentFunction`, `rendererFunctionResponse` and `error`.
- **Components** are flat: `{ id, component: "<Type>", "@catalogId"?, "@accessibility"?, "@metadata"?, ...props }`. The root has `id: "root"`. A component's `@catalogId` overrides the surface default, so one surface can mix `core/v1` and `sales/v1` components.
- **Bindings:** `{ "@path": "/json/pointer" }`. Function calls: `{ "@call": "<name>", "args": {...} }`. `Child` is a component ID, and `ChildList` is either an array of IDs or `{ componentId, path }` (a template).
- **Action** is `{ event: { name, context?, userMessage? } }` or `{ functionCall: {...} }`.
- **Catalog document fields:** `$schema`, `$id`, `protocolVersion`, `title`, `description`, `catalogId` (required), `metadata.extensions`, `instructions` (catalog-level markdown), `components` (name → JSON Schema plus `allowedParents`, `allowedChildren` and `metadata.extensions`), `functions` (name → `{ @call, args }` schema plus `returnType`, `allowedCallers`), `$defs` (`anyComponent`, `anyFunction`, leaf types).
- **Per-component instructions:** a v1.0 `ComponentDefinition` has no `instructions` field. **Decision:** each component's agent guidance goes in its JSON Schema `description`, and the same text goes in `metadata.extensions.purplestar.instructions` with the PurpleStar-specific data. Extension keys must be UAX #31 identifiers (no dots), so all PurpleStar data sits under one `purplestar` key.
- **Basic catalog name clash:** the v1.0 basic catalog already has a `ChoicePicker` (`options`, `value` as a DynamicStringList, `variant`, `displayStyle: chips`). `sales/v1` still defines its own `ChoicePicker` as the spec asks. It can be told apart by `@catalogId`, and on a shared surface the sales one wins only where `@catalogId` names `sales/v1`.
- **React API:** `MessageProcessor` (from `@a2ui/web_core`) is built with `new MessageProcessor(catalogs, actionHandler?, options?)`. Feed it with `processMessages(msgs)` and render with `<A2uiSurface surface={surfaceModel} />`. Custom components use `createComponentImplementation(api, ReactFC)`, where `api = { name, schema: zod, allowedParents?, allowedChildren? }` and the props come resolved, with setters for bound values and actions as callables. Catalogs are `new Catalog(id, "1.0", components, functions)`. Actions arrive at the `actionHandler` as an `ActionPayload { name, surfaceId, sourceComponentId, timestamp, context }`.
- Since 0.15, `A2uiSurface` renders **nothing** for an unknown component type and reports it through `onError`. The spec's "Needs a newer catalog" placeholder therefore needs an adapter. `packages/a2ui-react` implements one (see the renderer notes in CLAUDE.md).
- `@a2ui/web_core` and `@a2ui/react` depend on **zod 3** (`^3.25.76`). `@modelcontextprotocol/server@2` needs **zod 4** (`^4.2`). In npm workspaces, `platform/api` gets its own zod 4. Everything else uses zod 3.

### MCP
- `createMcpHandler(factory, { route, authContext, ... })` from `agents/mcp/server` is stateless: it builds a fresh `McpServer` (from `@modelcontextprotocol/server@2.4.0`, an optional peer that must be installed at that exact version) on every request. It serves Streamable HTTP for draft `2026-07-28` and 2025-era stateless clients. It needs `nodejs_compat` (AsyncLocalStorage). `getMcpAuthContext()` reads `authContext.props`.
- **Decision:** the Worker checks the bearer builder key first and calls a factory that registers write tools only when a valid builder is present. The builder identity goes in `authContext.props`.
- It validates `Origin`. Requests without one (CLI clients) are allowed. Localhost and the endpoint's `workers.dev` host are allowed by default.

### jose
- `jose@6` is Web Crypto only and runs on Workers. Uses: `importJWK`, `SignJWT` (ES256), `createLocalJWKSet` / `jwtVerify`, `exportJWK`, `generateKeyPair('ES256', { extractable: true })`.

### Cloudflare
- Wrangler 4.168. Multi-Worker local dev runs one `wrangler dev` per Worker on fixed ports. Service bindings between them resolve through Wrangler's local dev registry. D1 is local (Miniflare).

## Alignment with the reference build (2026-11-29)

A second implementation of the same idea (the Replit "A2UI Platform") moved further on components and look. Almanac adopted its components and portal look without changing its architecture (Workers, BFFs, signed tokens, safe-fetch, release script). Hand-off: `docs/handoff/almanac-alignment/` (gitignored).

- Package versions were reset to 1.0.0 under the PurpleStar name on 2026-12-01 (before any outside use; earlier tarballs deleted): `@purplestar/tokens` 1.0.0, `@purplestar/a2ui-react` 1.0.0. Catalogs: `core/v1` 1.1 (adds the nine missing A2UI basic components) and a new major **`sales/v2` 2.0** (the reference sales component set and property shapes, which are incompatible with `sales/v1`). Earlier frozen versions are byte-identical.
- `sales/v2` is self-contained (it lists the basic components and functions), keeps Almanac's catalog ID format and keeps per-component agent instructions. The parity test compares each frozen catalog with the renderer's own `Catalog.toJson()`.
- The renderer picks implementations by catalog ID and version; sales/v1 code is unchanged. Basic components come from `@a2ui/web_core` (Lit custom elements themed through `--a2ui-*`); Text gets a Markdown provider. Renderer tests that touch Lit use happy-dom with containers attached to `document.body`.
- Tokens 1.1.0 (1.0.0 had the first four): palette on `:root`, six semantic themes scoped to `.ps-theme-<id>` (which also sets background and text, so it goes on the surface area, never page chrome), mapped to `--a2ui-*`, `--chart-*` and typed chart themes. The build fails on any WCAG AA regression or a theme with a different token set. Fonts are self-hosted (Antonio, Inter, JetBrains Mono, IBM Plex Sans Condensed, Manrope). A light theme may name a dark theme as `darkVariant` (daylight → dusk). `aliases.css` defines short names (`--ps-color-*`, `--ps-space-*`, ...) that the renderer's core/v1 and sales/v1 components use.
- Quote flow (see section 8 for the current 2.2 layout): Catalog, Configure and Quote Builder on sales/v2. Persona rules unchanged and enforced in the service. Exit and the breadcrumb send `portal.openOpportunities`; Export > Create proposal sends `proposal.create`.
- TCO and proposal are real services (not stored examples). The TCO chart is an SVG data URI built by the TCO service (section 8), so browsers still never call a service.
- Skipped on purpose: the reference registry shell (Almanac keeps its own registry and admin design), Replit auth, generated API hooks, `X-Demo-Persona`.
