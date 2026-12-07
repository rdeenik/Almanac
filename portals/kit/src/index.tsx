import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import type { ComponentType } from "react";
import { RENDERER_VERSION, COVERAGE } from "@purplestar/a2ui-react";
import { PortalProvider } from "./context.js";
import type { PortalConfig } from "./config.js";
import { applyScheme, readScheme } from "./scheme.js";
import "./kit.css";

// The kit: BFF client, A2UI hosts (quote, proposal), chat, portal.* routing and data hooks. Each portal owns its shell.
export type { PortalConfig } from "./config.js";
export { PortalProvider, usePortal, usePortalConfig, useOpportunities, useQuotes } from "./context.js";
export { QuotePage } from "./pages/QuotePage.js";
export { ProposalRedirect } from "./pages/ProposalRedirect.js";
export { ChatPanel } from "./chat/ChatPanel.js";
export { bff, type Opportunity, type QuoteItem, type Session } from "./bff.js";
export { safeOpenUrl, routeAction } from "./actions.js";
export { useColorScheme, type SchemePreference } from "./scheme.js";

/** "A2UI 1.0 · @purplestar/a2ui-react 1.0.0 · sales/v2@2.0 …": the small meta line portals show in their footer. */
export const metaLine = () => `A2UI 1.0 · renderer ${RENDERER_VERSION} · ${Object.entries(COVERAGE).map(([id, v]) => `${/catalogs\/([^/]+)\/(v\d+)/.exec(id)?.slice(1).join("/")}@${v}`).join(" · ")}`;

export function mountPortal(config: PortalConfig, App: ComponentType) {
  document.body.setAttribute("data-ps-theme", config.theme);
  applyScheme(readScheme());
  document.title = config.title;
  createRoot(document.getElementById("root")!).render(<BrowserRouter><PortalProvider config={config}><App /></PortalProvider></BrowserRouter>);
}
