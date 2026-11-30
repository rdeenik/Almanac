import { describe, it, expect } from "vitest";
import { isTyping } from "../src/rows.js";

describe("keyboard shortcuts", () => {
  it("are ignored while the user is typing in an input, textarea, select or editable element", () => {
    const el = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as EventTarget;
    for (const t of ["INPUT", "TEXTAREA", "SELECT"]) expect(isTyping(el(t)), t).toBe(true);
    expect(isTyping(el("DIV", true))).toBe(true);
    for (const t of ["BODY", "BUTTON", "A", "TR"]) expect(isTyping(el(t)), t).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});
