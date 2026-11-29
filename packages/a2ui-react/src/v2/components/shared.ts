/** Helpers shared by the sales 1.2 components. */
export const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

/** A child reference from a ChildList: an id, or { id, basePath } for templated children. */
export const refId = (r: unknown): string => (typeof r === "string" ? r : String((r as { id?: string })?.id ?? ""));
export const refBase = (r: unknown): string | undefined =>
  typeof r === "string" ? undefined : ((r as { basePath?: string })?.basePath ?? undefined);

/** Locale-aware number for display; returns the input unchanged when it is not a number. */
export const fmtNum = (v: unknown): string => (typeof v === "number" && Number.isFinite(v) ? v.toLocaleString() : String(v ?? ""));
