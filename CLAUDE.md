# Almanac: PurpleStar service registry prototype

Read `docs/SPEC.md` (the full spec, plus the **Verified API notes** at the end) before changing anything. This file is the short version.

## Architecture

Everything is a Cloudflare Worker (free plan). Browsers only talk to their own portal's `/bff/*`.

```
browser ──► portal Worker (/bff/*, holds APP_CLIENT_ID/SECRET) ──service binding──► sales-quote / sales-agent
                 │                                                                     │
                 └─ POST /oauth/token (client credentials) ─► almanac-registry ◄─ JWKS ─┘ (cached)
sales-agent ──service binding (forwards caller token)──► sales-quote
almanac-admin (Cloudflare Access) ──► same D1 `almanac`
```

- **almanac-registry** (`platform/api`): REST `/api/v1/*`, MCP `/mcp`, OAuth `/oauth/token`, JWKS, frozen catalogs/packages/skills, public pages (`platform/web` build).
- **almanac-admin** (`platform/admin`): services, apps, builders, credentials, audit. Behind Cloudflare Access plus an in-code JWT and email allowlist check.
- **sales-quote** (`services/quote-service`): A2UI quote surface, D1 `quotes`, pricing.
- **sales-agent** (`services/agent-service`): scripted chat. Calls the quote service over the `QUOTE_SERVICE` binding.
- **sales-tco** (`services/tco-service`): 5-year TCO comparison for a quote. Reads the quote over `QUOTE_SERVICE` with the caller's token.
- **sales-proposal** (`services/proposal-service`): customer-facing proposal page. Reads the quote and TCO with its **own** client credentials, which must have the customer persona, so the page only holds list and net prices.
- **partner-portal / seller-portal** (`portals/*`): React SPA plus a BFF Worker each, with their own shells (partner: light helix site with a chat drawer; seller: keyboard-first Command Center in daylight/dusk light and dark modes with a docked agent) on the shared `portals/kit` (BFF, context, chat, quote host).
- **proposal-portal** (`portals/proposal-portal`): the customer's proposal page, server-rendered, at `/proposals/:quoteId?t=<share token>` (HMAC capability link signed by `sales.proposal`, 30 days, `@purplestar/auth` `share.ts`). Reads `sales.proposal` with its own customer-persona client.
- **customer-portal**: built in Phase 10 by a separate agent session, from the skill only. Installs packages from Almanac tarball URLs.

## Ground rules (non-negotiable)

1. **Services own logic, portals own style.** Pricing, discounts, margin, eligibility and permissions live only in services. No portal or Almanac code has pricing rules.
2. **Identity comes from a verified token, never from a header.** `persona` comes only from the signed token. Persona headers are ignored.
3. **Permissions are enforced in the service.** Fields a persona can't see are removed before sending.
4. **Browsers never hold secrets or call services directly.** No service URLs, tokens or secrets in browser bundles.
5. **Services emit outcomes, never navigate** (`quote.created`, `portal.openQuote`). The portal decides what to do.
6. **No styling in payloads.** Portals theme with tokens. No raw hex in component code (only in `packages/tokens/tokens/*.json`).
7. **The catalog is a contract.** Catalog IDs are permanent URIs with the major version in the path. Minor versions only add. Published catalogs, packages and manifests never change. Republishing a version with different content fails.
8. **Almanac is used at build time, plus token issuance at runtime.** Services verify tokens offline with cached JWKS. Portals cache tokens until 60s before expiry.
9. **Secrets never appear** in chat, code, logs, commits, payloads or tool output. Pipe one-time secrets straight into `wrangler secret put`.
10. **Verify before coding.** Check A2UI and library APIs against the typings. Don't invent field names. The A2UI target is **v1.0**.

## Security model (summary, full version in `docs/SECURITY.md`)

- Principals: admin (Cloudflare Access), builder (MCP sign-in through Cloudflare Access + OAuth, or a `bld_` key), app (`app_` client secret), service (`svc_` registration key plus its own client credentials).
- Secrets are 32 random bytes, base64url, with a prefix, and shown once. Only the SHA-256 hash and the first 8 characters are stored. Rotation keeps the old secret valid until the new one is first used (max 24h); a credential's first use revokes older ones of the same subject and type.
- `POST /oauth/token`: client credentials, HTTP Basic, ES256 JWT, 15 min. Claims: `iss sub aud scope persona iat exp jti` plus `kid`. **The persona is fixed per client.**
- Services verify signature, `iss`, `exp`, their ID in `aud` and the scope. 401 if missing or invalid, 403 for scope or persona. **No CORS headers.**
- **Nothing is anonymous** except `/health`, JWKS, OAuth metadata, `/oauth/token` and `/oauth/register`. Site pages, REST, catalogs, packages, skills and schemas need a caller (`platform/api/src/principal.ts`: builder key, registration key, client secret, Almanac token, or a builder's Cloudflare Access session for reads); MCP needs a signed-in builder or a builder key. Services serve their manifest, OpenAPI and examples only to Almanac's 60-second discovery token (`service:describe`, `platform/api/src/describe.ts`). Partner and seller portals both need an Access login. Every download, API call, page view, MCP session/tool and token is audited.

## Key implementation decisions

- **A2UI v1.0** messages: `{version:"1.0", createSurface|updateComponents|updateDataModel|deleteSurface}`. Components set `@catalogId` when not in the surface's default catalog.
- **Catalog IDs** are `{PLATFORM_URL}/a2ui/catalogs/<name>/v<major>/catalog.json`. `PLATFORM_URL` comes from `almanac.config.json`. Frozen files under `a2ui/catalogs/` store the literal token `{{PLATFORM_URL}}` and are substituted at serve and build time, so freezing doesn't depend on the deployed host. `catalogAliases` maps other hosts (for example a future company domain, or localhost) to the canonical ID.
- **Unknown components:** the renderer adapter (`packages/a2ui-react`) rewrites any component whose catalog or type it doesn't cover into an `UnknownComponent` before it reaches `MessageProcessor`, because `A2uiSurface` renders nothing for unknown types. The wire format stays pure A2UI.
- **zod:** A2UI packages need the Zod 3 API, but zod 3.25.76 has GHSA-mrhx-c7xc-m3w5. Every Zod 3 request resolves to `lib/zod3-compat` (a local package named `zod`, version `4.6.7-compat.0`) that re-exports zod 4.6.7's legacy `v3` entry, hardened by `patches/zod4+4.6.7.patch` (patch-package on postinstall). Workspaces depend on it with `file:`; the root override `zod@^3.25.76` covers `@a2ui/*`. The MCP SDK v2 uses the real zod 4.6.7, installed only in `platform/api`. `packages/catalogs/test/dependency-security.test.ts` guards it.
- **Versions (2026-12-01):** `@purplestar/tokens` 1.1.0 (palette + six semantic themes `helix`, `command-center`, `classic`, `proposal`, `daylight`, `dusk`, a `brand` color; daylight names dusk as its `darkVariant`, switched by `data-ps-scheme` on `<html>` or the system setting (kit `useColorScheme`); `--ps-theme-*` scoped to `.ps-theme-<id>`; WCAG AA gate; `css/aliases.css` short names for the core/v1 and sales/v1 components), `@purplestar/a2ui-react` 1.0.0 (renders core/v1 1.0–1.1, sales/v1 1.0–1.2 and sales/v2 2.0; sales/v2 code in `src/v2`, classes `ps2-*`), catalogs core/v1 1.1 and **sales/v2 2.0** (self-contained, reference component set). Services: sales.quote 2.2.1 (2.3.1 with power and space; subscriptions Platinum and Bronze; reference layout, 1-based steps, /form /ui /view data model, field registry in `@purplestar/contracts` `quoting.ts`), sales.agent 2.1.0 (guided quote wizard in chat), sales.tco 1.1.1 (`POST /elements`: picker, chart, view parts for the Quote Builder's TCO dialog), sales.proposal 1.0.0, all on sales/v2.
- **Naming:** the fictitious vendor is **PurpleStar** (products PurpleBlock: Xtreme95, Perf75, Perf45, Stor65; PurpleFile: Blade55), with a purple star mark (`--ps-theme-brand`). Packages are `@purplestar/*`, versioned from 1.0.0 (history reset on 2026-12-01, before any outside use); CSS names use the `ps` prefix; catalog component metadata sits under `metadata.extensions.purplestar`. Old product ids and option values in stored quotes are mapped on read.
- **Reference build:** `docs/handoff/almanac-alignment/` (gitignored) holds the Replit reference source and screenshots used for the alignment. The registry and admin keep Almanac's own Tailwind design; portals and services follow the reference.
- **Platform interfaces** (`quoteStore`, `quoteClient`, `registryDb`, `tokenVerifier`) each have a Cloudflare implementation and an in-memory implementation for Node tests.
- **In-account hops use service bindings.** HTTPS is used only for out-of-account services. Almanac's own outbound fetches (manifests, examples, OpenAPI, health) go through `createSafeFetch` (`platform/core/src/safe-fetch.ts`): binding map first, otherwise HTTPS only, private-range check via DNS over HTTPS, 5 s timeout, 256 KB cap, no redirects.
- **Release** (`scripts/release.ts`): frozen catalogs in `a2ui/catalogs/<name>/v<major>/<minor>/catalog.json` (+ `index.json`), tarballs in `published/purplestar-<pkg>/<version>.tgz` (+ `index.json`). Existing identical versions are skipped; existing versions with different content fail the whole release; nothing new also fails. Nothing is written until every check passes. `npm pack` is byte-reproducible, so tarballs are compared by hash.
- **Catalog documents always carry the canonical catalog ID** (from `almanac.config.json`), whatever host serves them. Links (tarballs, skills, schema `$id`) use the serving host (`PLATFORM_URL` env).
- **Validation** uses the frozen catalog JSON (the contract), not renderer code: each component is checked with `@cfworker/json-schema` against `ComponentCommon` + `catalog#/components/<Type>` with `unevaluatedProperties: false` (catches styling props). A2UI `common_types.json` is vendored in `packages/catalogs/schemas/`.
- **Registration** does not store rejected versions (so a fixed manifest can reuse the version). Identical re-registration returns the stored report (200); changed content for an existing version is 409.
- **MCP** (`platform/api/src/mcp.ts`, `oauth.ts`): an OAuth 2.1 protected resource (`@cloudflare/workers-oauth-provider` 1.2.4, grants in KV `OAUTH_KV`). No token → 401 with `resource_metadata`; clients register at `/oauth/register` and sign in at `/oauth/authorize` (Cloudflare Access app, email must be an active builder; consent page), tokens from the shared `/oauth/token` (client credentials still go to Almanac's ES256 issuer). A `bld_` key works as the bearer instead (`resolveExternalToken`). The builder is re-checked on every call (suspend = sessions end). Every tool for a signed-in builder. `corsOptions: false`. Tool arguments and results are never logged. Skills use the MCP Skills extension (SEP-2640, SDK `SkillCatalog`): `skills/list`/`skills/get` with digests, files at `skill://<name>/SKILL.md` (also plain resources for older clients), built once per isolate from the deployed `skills/` with the host filled in.
- **Sandbox apps**: persona customer, only `*:read` scopes of services with `allowSandboxClients` that serve customers, 14-day secret, max 10 per builder, `created_by = builder:<id>`. App dependencies: the app's own token (Almanac verifies its own JWT, no audience) or the creating builder's key.
- **Quote navigation** (`quote.nextStep/prevStep`) needs only `quote:read`. Callers without `quote:write` get a read-only surface (no edit actions, no Submit) and their step changes are not saved.
- **scaffold_app** returns a standalone React + Vite app and a dependency-free BFF Worker (`global_fetch_strictly_public` plus same-account service bindings derived from `*.workers.dev` hosts). Verified: it installs from the tarball URLs, typechecks, builds, and opens Q-1042 through the BFF with sandbox credentials.
- **Health** is checked at registration and refreshed lazily (in `waitUntil`) when a service detail is read and the last check is over 5 minutes old. No Cron Trigger yet.

## Deploy

`docs/SETUP.md` has the full steps; `docs/SECURITY.md` the security model. Every Worker is connected to Workers Builds with the repo root as root directory and `npx wrangler deploy --config <folder>/wrangler.jsonc` as deploy command (services add `&& npm run register -w <folder>`). Admin Access settings (`ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`) and `ADMIN_EMAILS` are secrets, so deploys never overwrite them. The admin has `preview_urls: false`.

## Repo layout

```
packages/contracts   action/persona/scope types, zod schemas, IDs, token claim types
packages/auth        issueToken (Almanac only), verifyToken, JWKS cache, secret hashing
packages/tokens      @purplestar/tokens: DTCG tokens -> CSS per theme (helix, command-center, classic, proposal, daylight, dusk)
packages/catalogs    catalog sources (core/v1, sales/v1), parity tests
packages/a2ui-react  @purplestar/a2ui-react: createRenderer, custom components, UnknownComponent
platform/api         almanac-registry Worker      platform/admin   almanac-admin Worker
platform/web         Almanac public pages (Vite)  platform/migrations  D1 SQL
services/*           sales-quote, sales-agent     portals/*        partner, seller, (customer)
a2ui/catalogs        frozen catalog versions      published        frozen package tarballs
schemas              service-manifest.schema.json skills           the two SKILL.md files
scripts              release.ts, register.ts, generate-signing-key.ts, dev.mjs
```

## Commands

```
npm install
npm run dev              # everything locally (wrangler dev + vite build --watch), no cloud account
npm test                 # vitest, all workspaces
npm run lint             # typecheck plus repo rule checks (no raw hex, no pricing words in portals, no secrets)
npm run build            # build packages and web assets
npm run release          # freeze catalogs and pack tarballs into published/ (refuses overwrites)
npm run register -w <service>   # post-deploy registration with Almanac (add -- --local against npm run dev)
npm run keys:generate    # ES256 signing key -> wrangler secret put (never printed); -- --rotate keeps the old public key
npm run deploy:first     # first deploy in binding order (registry bootstrap env, quote, agent, registry, admin, portals)
npm run deploy:quote     # demo moment 3: deploy only sales-quote; -- --power-space on|off flips the flag for that deploy
npm run db:migrate:remote  # D1 migrations on Cloudflare
npm run smoke:live       # public URL and security checks against the deployed Workers (docs/SETUP.md)
```

Local ports: registry 8787, admin 8788, quote 8791, agent 8792, TCO 8793, proposal 8794, partner 8801, seller 8802, customer 8803, proposal portal 8804.
