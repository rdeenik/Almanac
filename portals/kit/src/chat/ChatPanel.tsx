import { usePortalConfig } from "../index.js";

/** Placeholder until the agent service exists (Phase 5). */
export function ChatPanel() {
  const config = usePortalConfig();
  return <aside className="chat"><h2>{config.assistantName}</h2><p className="muted">Coming soon.</p></aside>;
}
