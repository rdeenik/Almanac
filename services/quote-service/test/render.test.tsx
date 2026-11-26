// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { createRenderer } from "@everpure/a2ui-react";
import { openMessages, updateMessages } from "../src/surface.js";
import { seedQuote } from "../src/store.js";

describe("quote payloads render without errors in the official renderer stack", () => {
  for (const persona of ["partner", "seller", "customer"] as const)
    for (const powerSpace of [false, true])
      for (const step of [0, 1, 2])
        it(`${persona} step ${step + 1}${powerSpace ? " with power and space" : ""}`, () => {
          const errors: unknown[] = [];
          const r = createRenderer({ theme: "helix", onError: (e) => errors.push(e) });
          const q = { ...seedQuote(), step };
          r.process(openMessages(q, { persona, powerSpace }));
          r.process(updateMessages({ ...q, status: "pending" }, { persona, powerSpace }));
          expect(errors).toEqual([]);
          expect(r.processor.model.surfacesMap.get("quote-Q-1042")).toBeTruthy();
        });
});
