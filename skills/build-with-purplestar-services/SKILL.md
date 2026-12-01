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

1. Connect the MCP server at `{{PLATFORM_URL}}/mcp` (Streamable HTTP). **Every MCP call needs a signed-in Almanac builder.** Two ways:
   - **Sign in (preferred).** Add the server without a header. Your MCP client gets a `401` that points to Almanac's sign-in and opens it in the user's browser (in Claude Code: `/mcp`, then Authenticate). The user signs in with their builder email through Cloudflare Access and clicks Allow. You never see a secret.
   - **Builder key (agents without a browser).** If the environment variable `ALMANAC_BUILDER_KEY` is set, send it as `Authorization: Bearer` on the connection instead.
2. If neither works, stop and ask the user to sign in, or to get builder access from an Almanac admin. Never ask them to paste a key into chat. The REST endpoints at the end of this file are a fallback with the same rules: nothing on Almanac is anonymous, so every request sends `Authorization: Bearer $ALMANAC_BUILDER_KEY`. Every call, download and sign-in is written to Almanac's audit log.

## Workflow

### 1. Discover
Call `search_services` with the capability the user asked for, and the persona if known (partner, seller, customer). If nothing fits, tell the user which capability is missing rather than building it yourself.

### 2. Inspect
Call `get_service` for each candidate. Read its interfaces, surfaces, inputs, outcomes, actions, the scopes each action needs, personas and example payloads. Check the service supports the persona your app serves. If a service is deprecated, use its replacement.

### 3. Resolve versions
Call `resolve` with the chosen services and the theme (`helix`, `command-center`, `classic`, or ask the user). Use exactly what it returns.
- If it reports a conflict, show it to the user with the options it gives. Don't pick versions by hand.
- Packages install from tarball URLs of the form `{{PLATFORM_URL}}/packages/purplestar-a2ui-react/<version>.tgz`; always take the versions from `resolve`, never from this example.
- **Downloads need a credential.** Put the `npmrc` line `resolve` returns in the app's `.npmrc` (`//<almanac host>/:_authToken=${ALMANAC_TOKEN}`), so npm sends `ALMANAC_TOKEN` to Almanac and nowhere else. `ALMANAC_TOKEN` is the app's client secret (step 5) or the builder key. Set it from a file, never print it: `export ALMANAC_TOKEN="$(sed -n 's/^APP_CLIENT_SECRET=//p' .dev.vars)"`. In CI (for example Workers Builds), store the app's client secret as a build secret named `ALMANAC_TOKEN`.
- Then run the install command it returns. Get the credentials (step 5) first if the app has none yet.

### 4. Scaffold
For a new app, call `scaffold_app` and write the files it returns. They include:
- **Renderer setup.** `createRenderer({ catalogs, theme, onAction })` with the catalog list from `resolve`.
- **BFF.** A Worker (or server) route `/bff/a2ui/<serviceId>` that gets a token from `{{PLATFORM_URL}}/oauth/token` with the app's client credentials, caches it until a minute before it expires, and forwards requests to the service with `Authorization: Bearer`. It maps action prefixes to services and turns errors into readable messages.
- **Theme.** The theme CSS from `@purplestar/tokens`.

### 5. Get credentials
Call `create_sandbox_app` with the app name and services. It returns a client ID and secret **once**, plus the exact commands to store them. Run those commands immediately so the values go straight into the app's secrets (`APP_CLIENT_ID`, `APP_CLIENT_SECRET`) and into `.dev.vars` for local work. Don't echo, log or repeat them. The client secret is also the app's `ALMANAC_TOKEN` for package installs (step 3).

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
Every request needs `Authorization: Bearer $ALMANAC_BUILDER_KEY` (an app may also use its own access token or client secret).
- `GET {{PLATFORM_URL}}/api/v1/services?q=<text>&persona=<persona>`
- `GET {{PLATFORM_URL}}/api/v1/services/<id>`
- `GET {{PLATFORM_URL}}/api/v1/catalogs/<name>`
- `POST {{PLATFORM_URL}}/api/v1/resolve` with `{ "services": [{ "id": "sales.quote" }], "theme": "classic" }`
- `POST {{PLATFORM_URL}}/api/v1/validate/payload` and `/api/v1/validate/app`
- `POST {{PLATFORM_URL}}/api/v1/sandbox-apps` with `Authorization: Bearer $ALMANAC_BUILDER_KEY`
- `PUT {{PLATFORM_URL}}/api/v1/apps/<appId>/dependencies` with `Authorization: Bearer $ALMANAC_BUILDER_KEY`
- `POST {{PLATFORM_URL}}/oauth/token` (client credentials, HTTP Basic) for access tokens
