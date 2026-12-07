import { useCallback, useEffect, useState } from "react";

/** Light/dark preference for themes that declare a dark variant (daylight -> dusk in @purplestar/tokens). The tokens
 * CSS switches on `data-ps-scheme` on <html>; without it the system setting decides. Only CSS changes, so open
 * surfaces and the chat keep their state. */
export type SchemePreference = "system" | "light" | "dark";
const KEY = "ps-scheme";

export function readScheme(): SchemePreference {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch { return "system"; }
}

export function applyScheme(pref: SchemePreference) {
  const root = document.documentElement;
  if (pref === "system") root.removeAttribute("data-ps-scheme");
  else root.setAttribute("data-ps-scheme", pref);
  try { if (pref === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, pref); } catch { /* storage off */ }
}

/** The preference, a setter, and the scheme in effect now. */
export function useColorScheme() {
  const [pref, setPref] = useState<SchemePreference>(readScheme);
  const media = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
  const [systemDark, setSystemDark] = useState(() => media?.matches ?? false);
  useEffect(() => {
    if (!media) return;
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    media.addEventListener("change", on);
    return () => media.removeEventListener("change", on);
  }, [media]);
  const set = useCallback((p: SchemePreference) => { applyScheme(p); setPref(p); }, []);
  const effective: "light" | "dark" = pref === "system" ? (systemDark ? "dark" : "light") : pref;
  return { preference: pref, setPreference: set, effective };
}
