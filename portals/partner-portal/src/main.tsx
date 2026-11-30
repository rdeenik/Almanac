// Tokens 2.x: fonts and theme variables only. The kit and the components bring their own styles.
import "@purplestar/tokens/css/fonts.css";
import "@purplestar/tokens/css/themes.css";
import { mountPortal } from "@purplestar/portal-kit";
import { App } from "./App.js";
import "./partner.css";

mountPortal({
  title: "Partner Portal · PurpleStar",
  theme: "helix",
  chat: { title: "Quote assistant", placeholder: "Ask for a sizing and I will draft a quote.", examples: ["Size 350 TB for VMware, 3 years", "Compare terms for 500 TB"] },
  routes: { opportunities: "/opportunities", opportunity: (id) => `/opportunities/${encodeURIComponent(id)}` },
}, App);
