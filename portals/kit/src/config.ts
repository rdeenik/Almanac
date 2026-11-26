export interface PortalConfig {
  /** Shown in the header. */
  title: string;
  /** @everpure/tokens theme. */
  theme: "helix" | "command-center" | "pure1";
  tagline: string;
  /** Copy for the chat panel. */
  assistantName: string;
  /** Show the demo reset button (needs demo:reset on the app). */
  showReset?: boolean;
}
