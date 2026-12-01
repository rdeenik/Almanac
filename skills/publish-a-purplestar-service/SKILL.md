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
| `GET /.well-known/service-manifest.json` | Discovery token | Your manifest (step 4) |
| `GET /health` | Public | 200 with `{ "ok": true, "version": "<semver>" }` |
| `POST /a2ui` | Token | Open requests and user actions, returns A2UI server messages |
| `GET /examples/<name>.json` | Discovery token | Example payloads listed in the manifest, one per surface and persona |
| `GET /openapi.json` | Discovery token | If you list an `api` interface |

**Discovery files go only to Almanac.** Almanac reads them with its own token: subject `almanac:registry`, your service ID in `aud`, scope `service:describe` only, valid 60 seconds. Verify it like any token, with `service:describe` as the required scope. And refuse a token carrying `service:describe` on every other route (`@purplestar/auth` `verifyToken` does both). Builders see your manifest and examples through Almanac.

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

1. `POST {{PLATFORM_URL}}/api/v1/validate/manifest` with your manifest, sent with your registration key (or a builder key) as `Authorization: Bearer`. Every Almanac request needs a credential.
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
// Almanac reads the manifest itself (with its discovery token). Registering identical content again is a no-op (200).
const res = await fetch(`${base}/api/v1/services/${id}/versions`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
  body: JSON.stringify({ manifestUrl: `${publicUrl}/.well-known/service-manifest.json` }),
});
const report = await res.json();
if (res.status !== 200 && res.status !== 201) {
  console.error("Almanac registration rejected", report.errors ?? report.message);
  process.exitCode = 1;
} else {
  console.log("Almanac registration accepted", report.warnings);
}
```

Rules for this code.
- Never log the key, the `Authorization` header or the full request.
- A failed registration fails the build step loudly, but the deployed service keeps running.
- `PUBLIC_URL` must be the host the admin registered. Almanac rejects manifests from any other host.
- If your service installs Almanac packages (tarball URLs), add `//<almanac host>/:_authToken=${ALMANAC_TOKEN}` to its `.npmrc` and set `ALMANAC_TOKEN` to the registration key in the build environment. Every download is audited under your service.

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
