// Daylight theme; dark mode switches to Dusk through data-ps-scheme (portal-kit useColorScheme).
import "@purplestar/tokens/css/fonts.css";
import "@purplestar/tokens/css/themes.css";
import { mountPortal } from "@purplestar/portal-kit";
import { App } from "./App.js";
import "./seller.css";

mountPortal({
  title: "Command Center · PurpleStar",
  theme: "daylight",
  chat: { title: "Sizing agent", placeholder: "Ask for a sizing and I will draft a quote.", examples: ["Size 350 TB for VMware, 3 years", "Compare terms for 500 TB"] },
  routes: { opportunities: "/pipeline", opportunity: (id) => `/opp/${encodeURIComponent(id)}` },
  showReset: true,
}, App);
