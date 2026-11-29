export function formatMoney(value: unknown, currency = "USD"): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return String(value ?? "");
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
  } catch {
    return n.toFixed(2);
  }
}

export function formatCell(value: unknown, format: string | undefined, currency?: string): string {
  if (value === null || value === undefined) return "";
  if (format === "currency") return formatMoney(value, currency);
  if (format === "number" && typeof value === "number") return new Intl.NumberFormat().format(value);
  return String(value);
}

export function asArray<T = Record<string, unknown>>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}
