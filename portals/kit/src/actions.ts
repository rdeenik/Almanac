import { serviceForAction, type A2uiResponse } from "@everpure/contracts";
import type { ActionEvent } from "@everpure/a2ui-react";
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
