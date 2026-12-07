# Demo script

Six moments, about 12 minutes. All data, products and prices are illustrative; the vendor "PurpleStar" and its products are fictitious.

## Before you start

| Window | URL | Notes |
|---|---|---|
| **A** (left half) | https://partner-portal.rdeenik.workers.dev | Partner Portal, light "helix" theme (warm cream, orange) |
| **B** (right half) | https://seller-portal.rdeenik.workers.dev | Command Center, "daylight" theme with a "dusk" dark mode (Auto/Light/Dark switch in the top bar), with the Deal assistant. Behind a Cloudflare Access login |
| **C** (spare tab) | https://almanac-registry.rdeenik.workers.dev | Almanac public pages |
| **Terminal** | in the repo folder | only for moment 3 |
| **E** (moment 5) | opens by itself from **Open proposal ↗** | The customer's proposal page, a new tab |
| **D** (moment 6) | the customer portal URL from the Phase 10 session | |

1. Open window **B** once and sign in through Cloudflare Access (an email code), so the login screen doesn't appear mid-demo. The login lasts 24 hours.
2. In window **B**, click **Reset demo** in the footer. This reseeds quote Q-1042 (PurpleBlock //Stor65, 350 TB, VMware, 36 months, draft) and you land on the opportunity list.
3. Check that power and space is **off**: https://sales-quote.rdeenik.workers.dev/health shows `"version":"2.2.1"`. If it shows `2.3.1`, run `npm run deploy:quote -- --power-space off`.
4. Optional: put the two portal windows side by side at about the same width.

## 1. Same quote, two portals

**Point:** one service, one payload, two very different apps. The service decides what each persona may see.

1. In **A** (partner) and **B** (seller), open quote Q-1042 on "Northwind Logistics" (Opportunities, or the Q-1042 chip). Both open on step 1, **Catalog**: a search box, a Grid/List toggle, filters (SKU type, family, capacity, line, generation) and the product grid. PurpleBlock //Stor65 is selected.
2. Show that both are on the same quote: the same breadcrumbs (Opportunities / 006-8KX2 · VMware refresh, primary data center / Northwind refresh quote) and the same stepper. Drag the capacity filter or pick a family: the grid filters in the browser, nothing is sent.
3. Show the difference in style: cream with orange and condensed display headings (helix) versus the friendly violet Command Center (daylight; flip it to dusk with the Dark switch and the quote surface follows without reloading). Neither portal has its own quote UI code; both render the same A2UI surface from catalog `sales/v2`.
4. Click **Next** in **B**. Step 2, **Configure**: the product panel (spec tiles, capacity unit, workload, capacity slider, connectivity, DC power, adapters), the collapsible **Subscription** and **Professional Services** panels, and the **Sites** card on the right. Drag the slider to **500 TB**: the Sites card re-prices at once (with the 10% volume break) without the page jumping. Set it back to **350 TB**.
5. Click **Next** in both. Step 3, **Quote Builder**: show the difference in data. **B** (seller) shows List, Net, Blended Discount, discount tags and Seller Margin, and the line table has contractual, additional and total discount, net and credits. **A** (partner) shows List and **Partner Amount**, and the table stops at Unit Partner Price and Partner Total. The persona comes from the signed token, not from the browser.
6. Optional, for technical audiences: in **A**, open DevTools → Network, click **Next** and select the `/bff/a2ui/sales.quote` request. The response has no margin or discount anywhere, because the service removed them before sending.

## 2. Chat to quote

**Point:** an agent and a GUI work on the same real quote through the same service.

1. In **B**, click **Exit** (or the **Opportunities** breadcrumb).
2. In the **Sizing agent** panel (in **A** the **Quote assistant**, opened from the header button or the round button), type `Size 350 TB for VMware, 3 years` and press **Send**.
3. The assistant says what it picked up (capacity, workload, term) and asks **which opportunity** the quote is for. Pick **006-4MT9 · Contoso Health** and click **Continue**. (Naming it in the message, "Size 350 TB for Contoso", skips this question.)
4. The **Catalog** step shows the same filters and product cards as the quote flow. Click **Next** to walk through product, subscription and services (the same fields as step 2 of the quote flow, prefilled), or **Use defaults and review**.
5. The **Summary** shows the persona's stats from the quote service (margin for the seller only), the configuration and a term comparison. Click **Create quote**. The assistant confirms the new quote (for example Q-1043) for Contoso Health and offers **Open quote**; the quote appears on the opportunity without a reload.
6. Click **Open quote**. The portal opens step 3, **Quote Builder**. This is a real quote in the quote service, with everything chosen in the chat.

## 3. Ship once

**Point:** a change to one service shows up in every app on reload, with no app deploy.

1. In **A** and **B**, have Q-1042 open on **step 2 (Configure)**. Point out that there is no "Power and space" panel.
2. In the terminal, run:

   ```bash
   npm run deploy:quote -- --power-space on
   ```

   This deploys **only** the quote service, as version 2.3.1, with the power and space estimate (a `StatRow`). It waits until the live service reports 2.3.1.
3. Reload **A** and **B**. Both show a **Power and space** panel, each in its own theme. Neither portal was rebuilt or redeployed.
4. Turn it off again: `npm run deploy:quote -- --power-space off`.

The flag set by `deploy:quote` lasts until the next Workers Build of `sales-quote`, which uses `FEATURE_POWER_SPACE` from `services/quote-service/wrangler.jsonc`.

## 4. Same component, any producer

**Point:** the agent and the quote flow are different services, but they use the same catalog component, so they look and behave the same.

1. In **B**, compare the option table in the chat (moment 2) with the term and option tables elsewhere: same component (`OptionTable` from `sales/v2`), same row shape, same selection behaviour. On step 2 of a quote, the **Installation Services** table is the same component again, wired to the quote.
2. In **C**, open **Components**. The `sales/v2` tab lists every component with its agent instructions ("Use for…, do not use for…"), its properties and a live preview in each of the six themes. Click the preview buttons: actions are logged on the page, never sent.
3. Optional: the portal footer lists what the app renders, `@purplestar/a2ui-react` 1.0.0 and catalogs `core/v1`, `sales/v1` and `sales/v2`.

## 5. TCO and the customer proposal

**Point:** services compose. The app places other services' surfaces; each service still owns its numbers and its persona rules.

1. In **B**, on step 3 of Q-1042, click **TCO**. The dialog's parts come from a separate service, `sales.tco`, which the quote service calls with the portal's own token. The seller gets the competitor picker and the comparison table. Change **Compare against** to another vendor: the figures and the table re-compute.
2. In **A** (partner), click **TCO**: the partner gets the picker and a chart instead, drawn in the partner's theme from the design tokens, costed on the partner price.
3. In **B**, click **Documents → Create proposal** (or **Export → Create proposal**). The box now says the proposal is ready; click **Open proposal ↗**. The customer's proposal opens in a new tab, on its own portal (`proposal-portal`), in the serif **proposal** theme: a cover for Northwind Logistics, why this platform, the sizing, the 5-year TCO with chart and saving, and **Your investment** with the customer's line items. Nothing on it shows discount, margin or partner price: the page is read with customer-persona credentials only.
4. Show that it's a capability link: remove `?t=…` from the address and reload, and it's a 404. In **A**, the opportunity now shows **Proposal ready ↗** without a reload.
5. Optional: print it (Cmd+P). The cover is page one; sections don't split.

## 6. An agent builds an app from the skill alone

**Point:** the platform is self-service. A fresh agent, with only Almanac, builds a working, secure app.

**Beforehand (Phase 10):** a separate Claude Code session, in an empty folder, with only the Almanac MCP server and a builder key, was given:

> Build a customer portal that lets a customer open and review quote Q-1042, using PurpleStar services

> **Status:** Phase 10 hasn't run yet. Until it has, skip this moment or show it as a story; window **D**'s URL comes from that session.

1. In **D**, open the customer portal and then quote Q-1042.
2. Show that the customer sees **list and net price only**, and that the surface is read-only: inputs are disabled and there is no Submit.
3. In **C**, open **Services → sales.quote**. Under consumers, the customer portal is listed as a registered app.

## After the demo

- In **B**, click **Reset demo** to reseed Q-1042 (this also forgets its proposal link; the old link keeps opening until it expires, showing the reseeded quote).
- Make sure power and space is off (step 3 under "Before you start").
- Quotes created from the chat stay in the demo database. They're harmless, and the reset doesn't remove them.
