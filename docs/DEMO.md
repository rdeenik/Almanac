# Demo script

Five moments, about 10 minutes. All data and prices are illustrative.

## Before you start

| Window | URL | Notes |
|---|---|---|
| **A** (left half) | https://partner-portal.rdeenik.workers.dev | Partner Portal, light "helix" theme |
| **B** (right half) | https://seller-portal.rdeenik.workers.dev | Command Center, dark "command-center" theme, with the Deal assistant |
| **C** (spare tab) | https://almanac-registry.rdeenik.workers.dev | Almanac public pages |
| **Terminal** | in the repo folder | only for moment 3 |
| **D** (moment 5) | the customer portal URL from the Phase 10 session | |

1. In window **B**, click **Reset demo** in the footer. This reseeds quote Q-1042 (350 TB, VMware, 36 months, draft), and you land on the opportunity list.
2. Check that power and space is **off**: open https://sales-quote.rdeenik.workers.dev/health. It should show `"version":"1.0.0"`. If it shows `1.1.0`, run `npm run deploy:quote -- --power-space off`.
3. Optional: put the two portal windows side by side at about the same width.

## 1. Same quote, two portals

**Point:** one service, one payload, two very different apps. The service decides what each persona may see.

1. In **A** (partner), click **Open Q-1042** on "Northwind Health: VMware refresh".
2. In **B** (seller), click **Open Q-1042** on the same row.
3. Show that both are on the same quote, with the same capacity (350 TB), workload, term and list price.
4. Show the difference in style: light versus dark theme, different density and fonts. Neither portal has its own quote UI code; both render the same A2UI surface.
5. Show the difference in data:
   - **B** (seller) shows **Discount** and **Margin**.
   - **A** (partner) shows **partner price** only, with no discount or margin.
   - The persona badge in each header comes from the signed token, not from the browser.
6. Optional, for technical audiences: in **A**, open DevTools → Network, move to another step (**Next** or **Back**) and select the `/bff/a2ui/sales.quote` request. The response contains no `margin` or `discount` fields at all, because the service removed them before sending.

## 2. Chat to quote

**Point:** an agent and a GUI work on the same real quote through the same service.

1. In **B**, go back to **Opportunities** (top left).
2. In the **Deal assistant** panel on the right, type `Size 350 TB for VMware, 3 years` and press **Send**.
3. The assistant answers with one sentence and an **option table** of three capacity points (200, 350 and 500 TB) with list and net prices, plus **Create quote** and **Compare terms**.
4. Select the **350 TB** row (it's preselected) and click **Create quote**.
5. The assistant confirms the new quote ID and offers **Open quote**. Click it.
6. The portal opens the GUI flow at **step 2, Term and options**, with 350 TB and 36 months already filled in. This is a real quote in the quote service, not a mock-up.

## 3. Ship once

**Point:** a change to one service shows up in every app on reload, with no app deploy.

1. In **A** and **B**, have Q-1042 open on **step 2 (Term and options)** or **step 3 (Review and submit)**. Point out that there is no "Power and space" section.
2. In the terminal, run:

   ```bash
   npm run deploy:quote -- --power-space on
   ```

   This deploys **only** the quote service. It turns on the power and space estimate, which makes it version 1.1.0, using the `StatRow` component from catalog `sales/v1` 1.1. It waits until the live service reports 1.1.0, in about 15 seconds.
3. Reload **A** and **B**. Both now show a **Power and space** section (estimated kW and rack units), each in its own theme. Neither portal was rebuilt or redeployed.
4. Optional: in Cloudflare, show that `partner-portal` and `seller-portal` have no new deployment.
5. Afterwards, turn it off again:

   ```bash
   npm run deploy:quote -- --power-space off
   ```

The flag set by `deploy:quote` lasts until the next Workers Build of `sales-quote`, which uses `FEATURE_POWER_SPACE` from `services/quote-service/wrangler.jsonc`. To make it permanent, change that value to `"true"` and push.

## 4. Same component, any producer

**Point:** the agent and the quote flow are different services, but they use the same catalog component, so they look and behave the same.

1. In **B**, look at the option table in the Deal assistant chat from moment 2.
2. Open Q-1042 in **B** and go to **step 2, Term and options**. The quote flow's option table is the same component.
3. In **C**, open **Components**, then **OptionTable**. It's one component in catalog `sales/v1`, with one schema. The agent service and the quote service each emit it, and the portal renders it with the same code.
4. Optional: the portal footer lists what the app renders, `@everpure/a2ui-react` and the catalogs `core/v1` and `sales/v1`. An app that doesn't know a component shows a clear placeholder instead of failing.

## 5. An agent builds an app from the skill alone

**Point:** the platform is self-service. A fresh agent, with only Almanac, builds a working, secure app.

**Beforehand (Phase 10):** a separate Claude Code session, in an empty folder, with only the Almanac MCP server and a builder key, was given:

> Build a customer portal that lets a customer open and review quote Q-1042, using Everpure services

It found the services, resolved the packages, installed them from Almanac's tarball URLs, scaffolded the app with a BFF, created a sandbox app, validated and registered.

1. In **D**, open the customer portal and then quote Q-1042.
2. Show that the customer sees **list and net price only**: no partner price, discount or margin. The surface is read-only, with no Submit.
3. In **C**, open **Services → sales.quote**. Under consumers, the customer portal is listed as a registered app.
4. Optional: tell the story of the session. It used only the skill and the MCP tools, never this repo.

## After the demo

- In **B**, click **Reset demo** to reseed Q-1042.
- Make sure power and space is off (step 2 under "Before you start").
- Quotes created from the chat stay in the demo database. They're harmless, and the reset doesn't remove them.
