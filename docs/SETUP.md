# Setup: deploying Almanac to Cloudflare

Everything runs on the Cloudflare Workers free plan, on the `rdeenik.workers.dev` subdomain.

| Worker | Folder | URL |
|---|---|---|
| `almanac-registry` | `platform/api` | https://almanac-registry.rdeenik.workers.dev |
| `almanac-admin` | `platform/admin` | https://almanac-admin.rdeenik.workers.dev (behind Cloudflare Access) |
| `sales-quote` | `services/quote-service` | https://sales-quote.rdeenik.workers.dev |
| `sales-agent` | `services/agent-service` | https://sales-agent.rdeenik.workers.dev |
| `partner-portal` | `portals/partner-portal` | https://partner-portal.rdeenik.workers.dev |
| `seller-portal` | `portals/seller-portal` | https://seller-portal.rdeenik.workers.dev |
| `sales-tco` | `services/tco-service` | https://sales-tco.rdeenik.workers.dev |
| `sales-proposal` | `services/proposal-service` | https://sales-proposal.rdeenik.workers.dev |

**Secrets never go into chat, code, commits or logs.** Every secret below is either piped into `wrangler secret put` by a script, or pasted by you at the `wrangler secret put` prompt or into a dashboard secret field.

## 1. Log in to Cloudflare (once)

```bash
npx wrangler login
```

A browser window opens. Approve access. Wrangler keeps the login on this machine; nothing is copied anywhere.

## 2. Create the two D1 databases

```bash
npx wrangler d1 create almanac
```

```bash
npx wrangler d1 create quotes
```

Each prints a `database_id` (not a secret). Put the IDs in:

- `almanac` → `platform/api/wrangler.jsonc` (two places: top level and `env.bootstrap`) and `platform/admin/wrangler.jsonc`
- `quotes` → `services/quote-service/wrangler.jsonc`

Replace the placeholder `00000000-0000-0000-0000-00000000000x`, then commit and push.

## 3. Create the tables

```bash
npm run db:migrate:remote
```

## 4. First deploy (in binding order)

```bash
npm run deploy:first
```

This builds everything, then deploys `almanac-registry` without service bindings, then `sales-quote` and `sales-agent`, then the registry again with its bindings, then the admin and both portals. Service bindings need their target Worker to exist, so this order matters only the first time.

## 5. Signing key

```bash
npm run keys:generate
```

Generates an ES256 key and stores it as the `ALMANAC_SIGNING_KEY` secret on `almanac-registry`. The private key is never printed or saved. Check: https://almanac-registry.rdeenik.workers.dev/.well-known/jwks.json shows one public key.

Rotation later: `npm run keys:generate -- --rotate` (keeps the old public key published until the last tokens expire).

## 6. Protect the admin with Cloudflare Access

1. Dashboard → **Workers & Pages** → `almanac-admin` → **Settings** → **Domains & Routes**.
2. On the `workers.dev` row, enable **Cloudflare Access**. (Preview URLs are turned off in `wrangler.jsonc`, so there is no unprotected URL.)
3. Open **Manage Cloudflare Access** (or Zero Trust → **Access** → **Applications** → the `almanac-admin` application):
   - Under **Policies**, allow only your email address.
   - Copy the **Application Audience (AUD) tag** (not a secret, but stored as one so deploys don't overwrite it).
4. Your team domain looks like `https://<team>.cloudflareaccess.com`. It is shown in Zero Trust → **Settings**, and it is the host of the login page you are sent to when you open the admin URL.
5. Store three admin secrets. Run each command and paste the value at the prompt:

```bash
npx wrangler secret put ADMIN_EMAILS --config platform/admin/wrangler.jsonc
```

```bash
npx wrangler secret put ACCESS_TEAM_DOMAIN --config platform/admin/wrangler.jsonc
```

```bash
npx wrangler secret put ACCESS_AUD --config platform/admin/wrangler.jsonc
```

`ADMIN_EMAILS` is a comma-separated list, for example `you@example.com`. Then open https://almanac-admin.rdeenik.workers.dev, sign in, and you should see the admin overview. Anyone else gets a 403 page.

## 6b. Protect the seller and partner portals with Cloudflare Access

Each portal's backend holds that portal's credentials (the seller's: margin, submit, demo reset; the partner's: partner pricing, quotes, proposals), so only allowlisted people may use it. This is a browser login only: agents, services and MCP never go through it. Do the steps below for `seller-portal`, then again for `partner-portal` (replace the name in each command); each portal gets its own Access application and allowlist.

1. Dashboard → **Workers & Pages** → `seller-portal` → **Settings** → **Domains & Routes**. On the `workers.dev` row, enable **Cloudflare Access** (preview URLs are off in `wrangler.jsonc`). Or create a self-hosted Access application for `<portal>.rdeenik.workers.dev` with the "Cloudflare account members" policy (how `partner-portal` was done on 2026-12-01).
2. **Manage Cloudflare Access**: under **Policies**, allow only your email address. Copy the **Application Audience (AUD) tag**.
3. Store three secrets on the seller portal. Run each command and paste the value at the prompt:

```bash
npx wrangler secret put ACCESS_TEAM_DOMAIN --config portals/seller-portal/wrangler.jsonc
```

```bash
npx wrangler secret put ACCESS_AUD --config portals/seller-portal/wrangler.jsonc
```

```bash
npx wrangler secret put ALLOWED_EMAILS --config portals/seller-portal/wrangler.jsonc
```

`ACCESS_TEAM_DOMAIN` is the same team domain as the admin's. `ALLOWED_EMAILS` is a comma-separated list. Until all three are set, the portal's `/bff/*` answers 403 (it fails closed). Open https://seller-portal.rdeenik.workers.dev (or https://partner-portal.rdeenik.workers.dev), sign in, and the portal works as before.

## 6c. Builder sign-in for the MCP server (Cloudflare Access)

Every MCP call needs a signed-in builder. The sign-in page, `https://almanac-registry.rdeenik.workers.dev/oauth/authorize`, sits behind its own Access application; Almanac then checks that the email belongs to an active builder.

1. Cloudflare dashboard → **Zero Trust → Access controls → Applications → Create new application → Self-hosted and private**. Public hostname: subdomain `almanac-registry`, domain `rdeenik.workers.dev`, path `oauth/authorize`. Name "Almanac builder sign-in", session 24 hours. (Done 2026-11-30.)
2. Policy "Almanac builders": **Allow**, include **Emails**: each builder's email. Add a builder here when you add them in the admin. Almanac still refuses any email that isn't an active builder.
3. Copy the application's **AUD tag** into `ACCESS_AUD_MCP` in `platform/api/wrangler.jsonc` (it's public, not a secret) and deploy the registry. Until then the sign-in page refuses everyone and only builder keys work.
4. Builders connect with `claude mcp add --transport http almanac https://almanac-registry.rdeenik.workers.dev/mcp`, then `/mcp` → Authenticate. To end someone's access, suspend the builder in the admin. Once suspended, Remove deletes the builder for good, with their keys and sandbox apps (the audit log keeps their history).

The grants live in the `OAUTH_KV` namespace (`wrangler kv namespace create OAUTH_KV`, ID in `platform/api/wrangler.jsonc`).

## 6d. Sign-in for the registry site; machine paths check credentials in code

Nothing on the registry is anonymous. People read the site after a Cloudflare Access login; agents, builds, apps and services send a credential, which the Worker checks (an Access login page would break npm and MCP clients). Two more Access applications on the registry host:

1. **"Almanac registry"**: self-hosted, hostname `almanac-registry.rdeenik.workers.dev`, no path (done 2026-12-01). Policy "Almanac builders" (the same emails as 6c). Copy its **AUD tag** into `ACCESS_AUD_WEB` in `platform/api/wrangler.jsonc` (public) and deploy. The Worker checks the Access JWT again, and the email must belong to an active builder; the site's own API calls carry the `CF_Authorization` cookie (reads only).
2. **"Almanac registry machine paths"**: self-hosted, same hostname, one destination per path: `api`, `mcp`, `oauth/token`, `oauth/register`, `.well-known`, `packages`, `a2ui`, `skills`, `schemas`, `health`. Policy **Bypass**, include **Everyone** (done 2026-12-01). Access steps aside on these paths; the Worker still refuses every request without a valid credential (401). `oauth/authorize` keeps its own application (6c), which is more specific.

To give someone the site, add them as a builder in the admin and to the policy emails. Builds that install Almanac packages need `ALMANAC_TOKEN` (an app's client secret, a service's registration key or a builder key) as a build secret; `.npmrc` sends it only to the registry host.

## 7. Connect each Worker to Workers Builds

For each Worker: Dashboard → **Workers & Pages** → the Worker → **Settings** → **Build** → **Connect** → GitHub → `rdeenik/Almanac`, branch `main`. Use these settings (the root directory is the repo root for every Worker, because they share npm workspaces):

| Worker | Root directory | Build command | Deploy command |
|---|---|---|---|
| `almanac-registry` | `/` | `npm ci && npm run build:registry` | `npx wrangler deploy --config platform/api/wrangler.jsonc` |
| `almanac-admin` | `/` | `npm ci && npm run build:admin` | `npx wrangler deploy --config platform/admin/wrangler.jsonc` |
| `sales-quote` | `/` | `npm ci` | `npx wrangler deploy --config services/quote-service/wrangler.jsonc && npm run register -w services/quote-service` |
| `sales-agent` | `/` | `npm ci` | `npx wrangler deploy --config services/agent-service/wrangler.jsonc && npm run register -w services/agent-service` |
| `partner-portal` | `/` | `npm ci && npm run build:partner` | `npx wrangler deploy --config portals/partner-portal/wrangler.jsonc` |
| `seller-portal` | `/` | `npm ci && npm run build:seller` | `npx wrangler deploy --config portals/seller-portal/wrangler.jsonc` |

**Build variables** (Settings → Build → **Variables and secrets**), all Workers: `NODE_VERSION` = `22`.

For `sales-quote`:

| Name | Type | Value |
|---|---|---|
| `ALMANAC_URL` | text | `https://almanac-registry.rdeenik.workers.dev` |
| `ALMANAC_SERVICE_ID` | text | `sales.quote` |
| `PUBLIC_URL` | text | `https://sales-quote.rdeenik.workers.dev` |
| `ALMANAC_REGISTRATION_KEY` | **secret** | from step 8 |

For `sales-agent`: the same with `sales.agent` and `https://sales-agent.rdeenik.workers.dev`.

**Build watch paths** (set 2026-12-01, Settings → Build → Build watch paths), so a push rebuilds only the Workers it touches. Every Worker also watches the shared `packages/**`, `lib/**`, `patches/**`, `package.json`, `package-lock.json` and `almanac.config.json`.

| Worker | Its own paths |
|---|---|
| almanac-registry | `platform/api/**`, `platform/core/**`, `platform/web/**`, `platform/migrations/**`, `a2ui/**`, `published/**`, `skills/**`, `schemas/**`, `scripts/stage-api-assets.mjs` |
| almanac-admin | `platform/admin/**`, `platform/core/**`, `platform/web/**` |
| sales-quote, sales-agent, sales-tco, sales-proposal | `services/<folder>/**`, `scripts/register.ts` |
| partner-portal, seller-portal | `portals/<folder>/**`, `portals/kit/**` |

When you add a folder a Worker depends on, add it to that Worker's watch paths. A push that changes both the registry and a service still builds both at once, in no fixed order: the register step then waits (backoff with jitter, up to 6 minutes, `REGISTER_WAIT_SECONDS`) until the new registry can read the manifest. To force an order, deploy the registry first and push the service change after it.

## 8. Create services, apps and your builder key in the admin

Open https://almanac-admin.rdeenik.workers.dev. Each secret is shown **once**, with a copy button.

1. **Services → Create a service**, twice:
   - `sales.quote`, name "Quote builder", team "CPQ", your contact email, allowed host `sales-quote.rdeenik.workers.dev`. Leave the service client scopes empty.
   - `sales.agent`, name "Sales assistant", team "Sales AI", allowed host `sales-agent.rdeenik.workers.dev`.

   For each, paste the **registration key** into the `ALMANAC_REGISTRATION_KEY` build secret of that Worker (step 7). The service's own client secret isn't used yet; you can skip storing it.
2. **Apps → Create an app**, twice:
   - `portal.partner`, persona **partner**, scopes `quote:read quote:write agent:chat`, audiences `sales.quote sales.agent`.
   - `portal.seller`, persona **seller**, scopes `quote:read quote:write agent:chat demo:reset`, audiences `sales.quote sales.agent`.

   For each, store the client ID and secret on that portal's Worker. Run each command and paste at the prompt:

```bash
npx wrangler secret put APP_CLIENT_ID --config portals/partner-portal/wrangler.jsonc
```

```bash
npx wrangler secret put APP_CLIENT_SECRET --config portals/partner-portal/wrangler.jsonc
```

```bash
npx wrangler secret put APP_CLIENT_ID --config portals/seller-portal/wrangler.jsonc
```

```bash
npx wrangler secret put APP_CLIENT_SECRET --config portals/seller-portal/wrangler.jsonc
```

3. **Builders → Add a builder** (yourself). Store the builder key as a local environment variable in your shell profile, by editing the file yourself (for example `~/.zshrc`):

   ```text
   export ALMANAC_BUILDER_KEY=<paste here>
   ```

   Open a new terminal afterwards.

   If you can't copy the key onto this machine (for example, you added the builder from your phone), issue a key here instead. The script stores it in `~/.config/almanac/builder-key` (mode 600) without printing it, and sends only its hash to D1. Its first use revokes the key the admin showed:

   ```bash
   npx tsx scripts/issue-builder-key.ts <builder-id>
   ```

   Then load it in `~/.zshrc` with `export ALMANAC_BUILDER_KEY="$(cat ~/.config/almanac/builder-key)"`.

## 8b. TCO and proposal services

Both Workers exist already (deployed once with wrangler, because the registry and the portals bind to them). To finish them:

1. **Admin → Services → Create a service**, twice:
   - `sales.tco`, name "TCO comparison", team "Value Engineering", allowed host `sales-tco.rdeenik.workers.dev`. Leave the service client scopes empty.
   - `sales.proposal`, name "Digital proposal", team "Sales Experience", allowed host `sales-proposal.rdeenik.workers.dev`, **service client persona `customer`**, scopes `quote:read` and `tco:read`.

   Each shows a registration key once: store it as the `ALMANAC_REGISTRATION_KEY` build secret of that Worker (step 7). For `sales.proposal`, also store its client credentials on the Worker. Run each command and paste at the prompt (the client ID is `sales.proposal`):

```bash
npx wrangler secret put SERVICE_CLIENT_ID --config services/proposal-service/wrangler.jsonc
```

```bash
npx wrangler secret put SERVICE_CLIENT_SECRET --config services/proposal-service/wrangler.jsonc
```

2. **Admin → Apps → `sales.proposal` → Edit**: audiences `sales.quote` and `sales.tco`. Save. (The proposal service refuses to run unless its token has the customer persona.)
3. **App URLs** (shown with an Open link in the admin and on the registry's Apps page): migration `0002_app_url.sql` adds the column and fills in the partner and seller portal addresses on `rdeenik.workers.dev`. Apply it with `npm run db:migrate:remote`; on another subdomain, set **App URL** under Admin → Apps → Edit. Leave it empty for the proposal portal, which is opened from a customer's link.
4. **Admin → Apps → `portal.partner` and `portal.seller` → Edit**: add scopes `tco:read`, `proposal:read`, `proposal:write` and audiences `sales.tco`, `sales.proposal`. Save. Portal tokens are cached for up to 15 minutes, so the new access shows within that time.
5. **Workers Builds** for `sales-tco` and `sales-proposal` as in step 7: build command `npm ci`, deploy command `npx wrangler deploy --config services/<folder>/wrangler.jsonc && npm run register -w services/<folder>`, variables `NODE_VERSION=22`, `ALMANAC_URL`, `ALMANAC_SERVICE_ID` (`sales.tco` / `sales.proposal`), `PUBLIC_URL` and the secret `ALMANAC_REGISTRATION_KEY`.

## 8c. Proposal portal (the customer's proposal page)

The `proposal-portal` Worker serves the customer's proposal at `https://proposal-portal.rdeenik.workers.dev/proposals/<quoteId>?t=<token>`. The link is made by `sales.proposal` when someone clicks **Create proposal**. It needs its own customer-persona app and a secret it shares with `sales.proposal`. Nothing secret is shown by these commands.

1. Deploy it once (it binds `sales-proposal`):

```bash
npx wrangler deploy --config portals/proposal-portal/wrangler.jsonc
```

2. Create its app client: persona **customer**, scope `proposal:read`, audience `sales.proposal`. The script writes the client to the `almanac` D1 (hash and prefix only) and pipes the ID and secret into the Worker's `APP_CLIENT_ID` and `APP_CLIENT_SECRET`:

```bash
npx tsx scripts/provision-app.ts portal.proposal --name "Proposal portal" --persona customer --scopes proposal:read --audiences sales.proposal --worker portals/proposal-portal/wrangler.jsonc
```

3. Set the link secret on both Workers (generated and piped, never shown). Running it again rotates the secret, and existing links stop working:

```bash
npx tsx scripts/set-share-secret.ts services/proposal-service/wrangler.jsonc portals/proposal-portal/wrangler.jsonc
```

4. `sales.proposal` reads the portal's address from `PROPOSAL_PORTAL_URL` in `services/proposal-service/wrangler.jsonc`.
5. Optional: connect `proposal-portal` to **Workers Builds** as in step 7, with build command `npm ci` and deploy command `npx wrangler deploy --config portals/proposal-portal/wrangler.jsonc` (it isn't a registered service, so no `npm run register`). Until then, deploy it with the command in 1.

`npm run smoke:live` checks the whole path: Create proposal returns a signed link, the link opens the customer page with customer prices only, and a bare link or another quote's token gets 404.

## 9. Register the services

In the dashboard, open the latest build of `sales-quote` and `sales-agent` and choose **Retry build** (or push any commit). The deploy command deploys and then registers; the build log shows the registration report. Then https://almanac-registry.rdeenik.workers.dev/services lists both, healthy.

## 10. Verify

```bash
npm run smoke:live
```

Runs the public URL and security checks against the live Workers. With `ALMANAC_BUILDER_KEY` set it also checks the MCP write tools and sandbox apps.

## Troubleshooting

- **Token endpoint returns 500**: the signing key is missing. Run step 5.
- **Admin says "Access is not configured"**: one of the three admin secrets is missing (step 6).
- **Portal says "This portal has no client credentials yet"**: step 8.2.
- **Seller portal says "No Cloudflare Access session" or "Access is not configured for this portal"**: step 6b.
- **Registration fails in the build log**: the service is deployed and keeps running. Read the errors in the report; most are a missing or wrong `ALMANAC_REGISTRATION_KEY` build secret, or the allowed host in the admin not matching the Worker's URL.
- **Deploy says a service binding target doesn't exist**: deploy in the order of step 4 (`npm run deploy:first registry-bootstrap quote agent registry`).
