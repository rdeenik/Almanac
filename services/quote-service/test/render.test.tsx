// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { createRenderer } from "@purplestar/a2ui-react";
import { openMessages, stepMessages, dataMessages } from "../src/surface.js";
import { seedQuote } from "../src/store.js";

describe("quote payloads render without errors in the official renderer stack", () => {
  for (const persona of ["partner", "seller", "customer"] as const)
    for (const powerSpace of [false, true])
      for (const step of [1, 2, 3])
        it(`${persona} step ${step}${powerSpace ? " with power and space" : ""}`, () => {
          const errors: unknown[] = [];
          const r = createRenderer({ theme: "helix", onError: (e) => errors.push(e) });
          const q = { ...seedQuote(), step };
          const canWrite = persona !== "customer";
          r.process(openMessages({ q, persona, step, powerSpace, canWrite }));
          r.process(stepMessages({ q, persona, step: step === 3 ? 2 : step + 1, powerSpace, canWrite }));
          r.process(dataMessages({ q: { ...q, status: "pending" }, persona, step, powerSpace, canWrite, notice: "Submitted." }, { resetForm: true }));
          expect(errors).toEqual([]);
          expect(r.processor.model.surfacesMap.get("quote-Q-1042")).toBeTruthy();
        });
});
