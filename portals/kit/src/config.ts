export interface PortalConfig {
  /** Product name of the portal, e.g. "Partner Portal". */
  title: string;
  /** @purplestar/tokens theme of the surfaces. */
  theme: "helix" | "command-center" | "classic" | "proposal" | "daylight" | "dusk";
  /** Copy and examples for the chat. */
  chat: { title: string; placeholder: string; examples: string[] };
  /** Where portal.openOpportunities / portal.openOpportunity go in this portal. */
  routes: { opportunities: string; opportunity: (id: string) => string };
  /** Show the demo reset (needs demo:reset on the app). */
  showReset?: boolean;
}
