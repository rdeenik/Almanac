/** Display formatting only. Values (including prices) always come from the service. */
export type CellFormat = "text" | "number" | "currency" | "percent" | "tb" | "months";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function formatValue(v: unknown, format: CellFormat | string | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  const n = typeof v === "number" ? v : Number(v);
  switch (format) {
    case "currency": return Number.isFinite(n) ? currency.format(n) : String(v);
    case "number": return Number.isFinite(n) ? number.format(n) : String(v);
    case "percent": return Number.isFinite(n) ? `${number.format(n)}%` : String(v);
    case "tb": return Number.isFinite(n) ? `${number.format(n)} TB` : String(v);
    case "months": return Number.isFinite(n) ? `${n} months` : String(v);
    default: return String(v);
  }
}

/** Minimal, safe Markdown for Text: headings and bold. No HTML, links or images. */
export function parseLiteMarkdown(text: string): { level: 0 | 1 | 2 | 3; parts: { bold: boolean; text: string }[] } {
  const m = /^(#{1,3})\s+(.*)$/s.exec(text);
  const level = (m ? m[1].length : 0) as 0 | 1 | 2 | 3;
  const body = m ? m[2] : text;
  const parts = body.split(/(\*\*[^*]+\*\*)/g).filter(Boolean).map((p) => (p.startsWith("**") && p.endsWith("**") ? { bold: true, text: p.slice(2, -2) } : { bold: false, text: p }));
  return { level, parts };
}
