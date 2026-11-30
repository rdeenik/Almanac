// Tokens 2.x: fonts and theme variables only. The kit and the components bring their own styles.
import "@everpure/tokens/css/fonts.css";
import "@everpure/tokens/css/themes.css";
import { mountPortal } from "@everpure/portal-kit";
import { App } from "./App.js";
import "./seller.css";

mountPortal({
  title: "Command Center · Tessera",
  theme: "command-center",
  chat: { title: "Sizing agent", placeholder: "Ask for a sizing and I will draft a quote.", examples: ["Size 350 TB for VMware, 3 years", "Compare terms for 500 TB"] },
  routes: { opportunities: "/pipeline", opportunity: (id) => `/opp/${encodeURIComponent(id)}` },
  showReset: true,
}, App);
