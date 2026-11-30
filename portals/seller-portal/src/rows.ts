import { useEffect, useState } from "react";

/** True when the user is typing, so single-key shortcuts must not fire. */
export const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

/** j/k (or arrows) move a row cursor, Enter opens it. One table at a time owns the cursor. */
export function useRowNav(count: number, onOpen: (i: number) => void, active = true) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "j" || e.key === "ArrowDown") { setI((x) => Math.min(count - 1, x + 1)); e.preventDefault(); }
      else if (e.key === "k" || e.key === "ArrowUp") { setI((x) => Math.max(0, x - 1)); e.preventDefault(); }
      else if (e.key === "Enter" && document.activeElement === document.body) onOpen(i);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, i, onOpen, active]);
  useEffect(() => { if (i > count - 1) setI(Math.max(0, count - 1)); }, [count, i]);
  return [i, setI] as const;
}
