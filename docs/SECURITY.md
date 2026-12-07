# Security model

Almanac is reachable from the internet by design, and nothing on it is anonymous: every download, read, build step and use needs a credential or a sign-in, and is written to the audit log. People sign in through Cloudflare Access; agents, services, portals and builds use credentials and short-lived tokens. All data in this prototype is illustrative.

## Principals and credentials

| Principal | Credential | Prefix | Issued by | Used for |
|---|---|---|---|---|
| Admin (a person) | Cloudflare Access login and an allowlisted email | none | Cloudflare | Admin pages and admin API only |
| Builder (a person and their agents) | Builder sign-in (Cloudflare Access email, then an OAuth access token for their MCP client), or a builder key for agents without a browser | `bld_` (key only) | Admin pages (builder record, key) | The Almanac MCP server (every tool), the registry site, REST and downloads, sandbox apps, app registration |
| App (portal or other consumer) | Client ID and client secret | `app_` | Admin pages, or self-service sandbox with a builder key | Exchanged for access tokens to call services; the secret (or a token) also authenticates the app's package installs |
| Service | Registration key, plus its own client ID and secret | `svc_` and `app_` | Admin pages, when the service is created | Registering versions; validation and downloads in its build; calling other services |

- Every secret is 32 random bytes, base64url, with its prefix. It is shown **once**.
- Almanac stores only the SHA-256 hash and the first 8 characters (for display and audit).
- Rotation issues a new secret. The previous one stays valid **until the new one is first used**, and at most **24 hours**.
- **Supersession:** the first successful use of a credential revokes every older unrevoked credential of the same subject and type (audit `credential.superseded`). This also covers secrets issued without rotation, so a subject never keeps stale keys around once a newer one is live. Different types (a service's registration key and its client secret) are independent.
- Expiry: 90 days for app and service credentials, 30 days for builder keys, 14 days for sandbox apps. The admin overview warns 14 days ahead.
- Every use updates `last_used_at` and writes `credential.use` to the audit log, by prefix.

## Access tokens

Almanac is the prototype's token issuer (OAuth 2.0 client credentials).

- `POST /oauth/token`: `grant_type=client_credentials`, client authentication by **HTTP Basic only** (a secret in the body is refused), optional `scope`, `audience` and `persona`.
- Response: an **ES256** JWT, valid **15 minutes**, header `typ: at+jwt` and `kid`. Claims: `iss sub aud scope persona iat exp jti`. `sub` is `app:<id>` or `svc:<id>`. `aud` is the list of service IDs the client may call.
- **The persona is fixed per client.** A `persona` parameter that differs from the client's persona is refused. Requested scopes must be a subset of the client's scopes.
- Signing key: private JWK in the `ALMANAC_SIGNING_KEY` secret. Public keys at `/.well-known/jwks.json`, metadata at `/.well-known/oauth-authorization-server`. During rotation the previous public key is published too (`ALMANAC_SIGNING_KEY_PREVIOUS`).

## How each hop is protected

| From | To | How |
|---|---|---|
| Browser | Its own portal | Cloudflare Access sign-in (partner and seller portals; the proposal page uses a capability link, below). The browser calls only `/bff/*` on its own origin. No token, secret or service URL reaches the browser (checked by `npm run smoke:live`). CSP `connect-src 'self'` |
| Portal BFF | Service | Client credentials → token, cached until 60 s before expiry (single flight). Service binding in the account. Only `authorization` and `content-type` are forwarded; nothing the browser sends (cookies, persona headers) reaches the service. Actions are only forwarded to the service that owns them |
| Agent service | Quote service | Service binding. The agent forwards the caller's token, which already lists `sales.quote` in its audience, so the quote service sees the original app and persona. A production build uses token exchange (on-behalf-of) instead |
| Service | Almanac | Registration with the `svc_` key, which only registers its own service. Token verification uses cached JWKS (refresh every 10 minutes or on an unknown `kid`; cached keys are kept if Almanac is down) |
| Builder's agent | Almanac MCP | **Every call needs a signed-in builder.** No credential gets `401` with `WWW-Authenticate: Bearer resource_metadata=…` (RFC 9728), which MCP clients follow to Almanac's sign-in: dynamic client registration, authorization code with PKCE (S256), `/oauth/authorize` behind a Cloudflare Access application (email code) whose email must belong to an active builder, a consent page (client name, redirect host, a warning for local apps; no framing, single-use form handle), then an access token (1 hour) and refresh token (30 days), stored hashed in KV (`@cloudflare/workers-oauth-provider` 1.2.4). Agents without a browser send `Authorization: Bearer bld_…` instead; an invalid key gets 401. The builder is checked on every call, so suspending a builder ends their sessions at once |
| Builder's agent, build, app or service | Almanac REST and downloads | **Every request needs a caller** (`platform/api/src/principal.ts`): `Authorization: Bearer` with a builder key, a service's registration key, an app's (or service's) client secret, or an access token Almanac issued; or, for people in a browser, the Cloudflare Access session of an active builder (`CF_Authorization` cookie, reads only, so a cross-site request can't change anything). A bearer credential that fails is refused; it never falls back to the cookie. Suspended builders, apps and services are refused. Writes check the kind of caller too: registration only with that service's key, sandbox apps only with a builder key, dependencies only by the app or the builder who created it. Responses are `private` (never in a shared cache). npm installs send `ALMANAC_TOKEN` through `.npmrc` (`//<host>/:_authToken=${ALMANAC_TOKEN}`), which npm sends only to that host |
| Almanac | A service's discovery files | Manifest, OpenAPI and examples are served only to Almanac's **discovery token**: subject `almanac:registry`, audience that one service, scope `service:describe` only, 60 seconds, sent only to the service's allowed host. `verifyToken` refuses a token with `service:describe` on every other route, and app tokens don't carry the scope. `/health` stays open (status and version only) |
| Admin | Admin pages | Cloudflare Access on the workers.dev URL (preview URLs off), plus in code: the `Cf-Access-Jwt-Assertion` JWT (team JWKS, issuer, audience) and the `ADMIN_EMAILS` allowlist. State-changing requests must come from the admin's own origin (CSRF) |
| Customer (anyone with the link) | Proposal portal | A capability URL: `/proposals/<quoteId>?t=<exp>.<sig>`, where `sig` is HMAC-SHA256 over `proposal:<quoteId>:<exp>` with `PROPOSAL_SHARE_SECRET`, a 32-byte secret held only by `sales.proposal` (signs) and `proposal-portal` (verifies). Valid 30 days, compared in constant time. A missing, expired, altered or other quote's token gets the same 404, checked before anything is read. The page is sent with `Referrer-Policy: no-referrer`, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex` and a CSP of `default-src 'none'` (inline styles and `data:` images only). Rotating the secret (`scripts/set-share-secret.ts`) revokes every link |
| Proposal portal | `sales.proposal` | Service binding with the portal's **own** app client: persona `customer`, scope `proposal:read`, audience `sales.proposal` only. The portal refuses a token with any other persona. `GET /proposals/:id/data` answers only customer-persona callers, and `sales.proposal` reads the quote and TCO with its own customer credentials, so no partner price, discount or margin can reach the page |
| `sales.proposal` | `sales.quote` (store the link) | `proposal.create` stores the link on the quote with the **caller's** token (`POST /quotes/:id/proposal`, `quote:write`, https URLs only), so the caller's own permission decides |
| Seller (a person) | Seller portal | Cloudflare Access on the workers.dev URL (preview URLs off), plus in code on every `/bff/*` call: the same Access JWT check (shared with the admin, in `@purplestar/auth`) and the `ALLOWED_EMAILS` allowlist. Fails closed when Access isn't configured. The local dev bypass works only with `ENVIRONMENT=development` on localhost. **The partner portal works the same way** (its own Access application and allowlist) |

**Portal BFF writes.** Every `/bff/*` POST must be `content-type: application/json`, and is refused when `Sec-Fetch-Site` is `cross-site` or `Origin` is present and isn't the portal's own origin. So a page on another site can't drive a portal's credentials with a `text/plain` form post (which needs no CORS preflight). `demo:reset` is on the seller client only, behind the seller Access login.

Services verify every request: signature, `iss`, `exp`, their own ID in `aud`, and the scope the action needs. 401 for a missing or invalid token, 403 for a missing scope or persona. **Services send no CORS headers**, and `OPTIONS` gets 405.

Permissions are enforced in the service: fields a persona may not see (discount, margin, partner price) are removed before the response is built. Callers without `quote:write` get a read-only surface.

## What is open, and why

Only what a client needs before it can have a credential: `/health` (status and version), the JWKS and OAuth metadata (`/.well-known/*`), the token endpoint, MCP client registration (`/oauth/register`, rate limited), and each service's `/health`. The builder sign-in page sits behind its own Cloudflare Access application. Everything else (site pages, REST, catalogs, packages, skills, schemas, MCP, portals, service discovery files) needs a caller.

## Audit log

Every check-in is written to the audit log (admin → Audit, filter by actor, action or subject), with the caller, never a secret, a token or a tool's arguments or results:

| Who | Actions |
|---|---|
| Agents (MCP) | `mcp.authorize` (sign-in and consent), `mcp.token` (each code exchange and refresh; `mcp.token.refused` for a suspended builder, whose grant is then revoked), `mcp.connect` (session start), `mcp.tool` (tool name), `mcp.skill` (skill lookup, `skills/get`), `mcp.resource` (skill file read) |
| Builds and installs | `download` (catalog, package tarball, skill, schema: path and caller), `credential.use` (which secret, by prefix) |
| Apps and services | `token.issue` / `token.refused` (every access token: the app's check-in, at least every 15 minutes while in use), `service.register` (and `service.register.rejected`), `api.read` / `api.call` (REST, with path) |
| People | `web.view` (registry page views by builder), plus Cloudflare Access's own login log; admin actions as before |

Each check-in also updates the credential's `last_used_at`, shown as "Last check-in" on the admin's Services and Apps pages.

The local dev bypass for the admin works only when `ENVIRONMENT=development`, `DEV_ADMIN_EMAIL` is set **and** the host is localhost. A unit test proves it is off in the deployed configuration.

## Outbound fetches by Almanac

Manifests, example payloads, OpenAPI documents, agent cards and health URLs are fetched only from the service's **allowed host** (set by an admin). In-account services are reached through service bindings. Anything else must be HTTPS, must not be an IP literal or a private name, and must not resolve (DNS over HTTPS) to a private range. Redirects are not followed. 5 second timeout, 256 KB limit. The only credential sent is the 60-second discovery token for that service (above).

## Abuse protection

- Rate limits (Workers rate limiting binding) by IP: public routes and MCP 300/min, `/oauth/token` 60/min, write and validation routes 30/min.
- Request bodies capped at 256 KB on Almanac, and at 64 KB on every portal `/bff/*` route and every service route (by `content-length` and by the bytes actually read, before any parsing): 413 above that.
- Services check the token before reading the body, so an unauthenticated caller always gets 401. Validation work is bounded (at most 20 services per resolve, 200 indexed operations, 100 skills).
- At most 10 active sandbox apps per builder.

## Known residual risk

- **zod advisory GHSA-mrhx-c7xc-m3w5: resolved (2026-11-29).** zod 3.25.76 is no longer installed. The Zod 3 API comes from zod 4.6.7's legacy `v3` entry through `lib/zod3-compat`, patched so oversized arrays and sets are rejected before their elements are parsed (`patches/zod4+4.6.7.patch`); a test fails if the patch is missing. The 64 KB body limits stay as defence in depth. `npm audit`: 0 vulnerabilities. Apps that install `@purplestar/a2ui-react` from a tarball bring their own zod; the 2.0.1 peer range accepts zod 3 or the compat build.
- **Proposal page persona.** The proposal service reads quotes and TCO with its own client credentials and refuses to work unless that client's token says persona `customer`. A partner or seller who opens a proposal therefore sees the customer's list and net price (the page is meant for the customer), never discount, margin or partner price.

## Secret handling rules

- Secrets never appear in chat, code, logs, commits, payloads or tool output shown to people.
- Scripts that create a secret pipe it straight into `wrangler secret put` (`npm run keys:generate`). The admin shows each secret once with instructions to store it as a Worker secret, Workers Builds secret or local environment variable.
- The register script never logs the key or the `Authorization` header. MCP tool arguments and results are never logged.
- Lint (`npm run lint`) fails on credential-looking literals and private JWK material in the repo.

## Incident playbook

| Event | Action |
|---|---|
| App or service secret leaked | Admin → Credentials → **Revoke** the leaked one (immediate), then **Rotate** to issue a new one and store it |
| Builder key leaked | Revoke it; suspend the builder if needed (all their keys stop working) |
| Signing key leaked | `npm run keys:generate` (without `--rotate`, so the leaked key is not kept). Every outstanding token stops verifying within the JWKS cache window (10 minutes) |
| Admin account compromised | Remove the email from `ADMIN_EMAILS` and the Access policy; review the audit log |

## Path to production

Only the issuer changes. Tokens come from the corporate identity provider, and service-to-service authentication follows the company's patterns (service identity, delegated access on behalf of users). Services already read the issuer and JWKS URL from configuration (`TOKEN_ISSUER`, `JWKS_URL`), so moving off Almanac as issuer is a configuration change.
