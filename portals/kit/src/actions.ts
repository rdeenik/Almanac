import { serviceForAction, type A2uiResponse } from "@purplestar/contracts";
import type { ActionEvent } from "@purplestar/a2ui-react";
import { bff } from "./bff.js";

/** Route an A2UI action: portal.* stays in the browser, everything else goes through the BFF to its service. */
export async function routeAction(a: ActionEvent, onPortalAction: (name: string, context: Record<string, unknown>) => void): Promise<A2uiResponse | void> {
  const target = serviceForAction(a.name);
  if (target === "portal") {
    onPortalAction(a.name, a.context);
    return;
  }
  if (!target) throw new Error(`No service handles ${a.name}`);
  return bff.a2ui(target, { version: "1.0", action: a });
}

/** portal.openUrl: only absolute http(s) URLs, opened in a new tab without access to this page. Returns whether it opened. */
export function safeOpenUrl(url: unknown, open: (u: string) => unknown = (u) => window.open(u, "_blank", "noopener,noreferrer")): boolean {
  let parsed: URL;
  try { parsed = new URL(String(url ?? "")); } catch { return false; }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  open(parsed.href);
  return true;
}
