// Tokens 2.x: fonts and theme variables only (no 1.x compatibility layer). Components bring their own styles.
import "@everpure/tokens/css/fonts.css";
import "@everpure/tokens/css/themes.css";
import { mountPortal } from "@everpure/portal-kit";

mountPortal({ title: "Command Center", theme: "command-center", tagline: "Tessera field sales", assistantName: "Deal assistant", showReset: true });
