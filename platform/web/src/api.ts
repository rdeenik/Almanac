import { useEffect, useState } from "react";

/** Same-origin reads of the REST API. The browser's Cloudflare Access session (a cookie) signs them; reads only. */
export function useApi<T>(path: string | null): { data: T | null; error: string | null; loading: boolean } {
  const [state, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: !!path });
  useEffect(() => {
    if (!path) return;
    let live = true;
    set((s) => ({ ...s, loading: true }));
    fetch(path, { headers: { accept: "application/json" } })
      .then(async (r) => {
        const j = (await r.json().catch(() => null)) as { message?: string; error?: string } | null;
        if (!live) return;
        if (!r.ok) set({ data: null, error: (j && (j.message || j.error)) || `HTTP ${r.status}`, loading: false });
        else set({ data: j as T, error: null, loading: false });
      })
      .catch(() => live && set({ data: null, error: "Almanac is unreachable", loading: false }));
    return () => { live = false; };
  }, [path]);
  return state;
}

export const ago = (iso: string) => {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 90) return `${s}s ago`;
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  if (s < 129600) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
};
