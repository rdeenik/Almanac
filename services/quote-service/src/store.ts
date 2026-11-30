import { DEMO_QUOTE_ID, DEMO_OPPORTUNITIES } from "@everpure/contracts";
import { DEFAULT_PRODUCT } from "./products.js";

/** Default quote name: "<account> quote" (the demo quote is "Northwind refresh quote"). */
export const quoteNameFor = (opportunityId: string) => `${DEMO_OPPORTUNITIES.find((o) => o.id === opportunityId)?.account ?? opportunityId} quote`;

/** Quotes stored before 2.0.0 have no product or configuration fields: fill in the defaults. */
export function normalize(q: Omit<Quote, "name" | "productId" | "connectivity" | "dcPower"> & Partial<Quote>): Quote {
  return { ...q, name: q.name ?? quoteNameFor(q.opportunityId), productId: q.productId ?? DEFAULT_PRODUCT, connectivity: q.connectivity ?? "ETH", dcPower: q.dcPower ?? false } as Quote;
}

export type QuoteStatus = "draft" | "pending" | "approved";
export interface Quote {
  id: string;
  opportunityId: string;
  /** Quote name shown in the flow; defaults to the opportunity name. */
  name: string;
  productId: string;
  connectivity: "ETH" | "FC";
  dcPower: boolean;
  capacityTb: number;
  workload: string;
  termMonths: number;
  /** Capacity points offered as options (TB). */
  options: number[];
  /** 0 catalog, 1 configure, 2 quote builder. */
  step: number;
  status: QuoteStatus;
  submittedAt: string | null;
  updatedAt: string;
  createdBy: string;
}

/** Storage interface: D1 in the Worker, memory in Node tests and local scripts. */
export interface QuoteStore {
  get(id: string): Promise<Quote | null>;
  put(q: Quote): Promise<void>;
  nextId(): Promise<string>;
  delete(id: string): Promise<void>;
  /** Quotes for one opportunity, oldest first. */
  listByOpportunity(opportunityId: string): Promise<Quote[]>;
  /** Every quote, newest first (at most 200). */
  listAll(): Promise<Quote[]>;
}

export const seedQuote = (now = new Date().toISOString()): Quote => ({
  id: DEMO_QUOTE_ID, opportunityId: "006-8KX2", name: "Northwind refresh quote", productId: DEFAULT_PRODUCT, connectivity: "ETH", dcPower: false, capacityTb: 350, workload: "vmware", termMonths: 36,
  options: [200, 350, 500], step: 0, status: "draft", submittedAt: null, updatedAt: now, createdBy: "seed",
});

type Row = { id: string; opportunity_id: string; data: string; status: QuoteStatus; submitted_at: string | null; updated_at: string };

export function d1QuoteStore(db: D1Database): QuoteStore {
  return {
    async get(id) {
      const r = await db.prepare("SELECT * FROM quotes WHERE id = ?").bind(id).first<Row>();
      if (!r) return null;
      return normalize({ ...JSON.parse(r.data), id: r.id, opportunityId: r.opportunity_id, status: r.status, submittedAt: r.submitted_at, updatedAt: r.updated_at });
    },
    async put(q) {
      const { id, opportunityId, status, submittedAt, updatedAt, ...data } = q;
      await db.prepare("INSERT INTO quotes (id, opportunity_id, data, status, submitted_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET opportunity_id = excluded.opportunity_id, data = excluded.data, status = excluded.status, submitted_at = excluded.submitted_at, updated_at = excluded.updated_at")
        .bind(id, opportunityId, JSON.stringify(data), status, submittedAt, updatedAt).run();
    },
    async nextId() {
      const r = await db.prepare("SELECT MAX(CAST(SUBSTR(id, 3) AS INTEGER)) AS n FROM quotes").first<{ n: number | null }>();
      return `Q-${Math.max(1042, r?.n ?? 0) + 1}`;
    },
    async delete(id) {
      await db.prepare("DELETE FROM quotes WHERE id = ?").bind(id).run();
    },
    async listAll() {
      const { results } = await db.prepare("SELECT * FROM quotes ORDER BY CAST(SUBSTR(id, 3) AS INTEGER) DESC LIMIT 200").all<Row>();
      return results.map((r) => normalize({ ...JSON.parse(r.data), id: r.id, opportunityId: r.opportunity_id, status: r.status, submittedAt: r.submitted_at, updatedAt: r.updated_at }));
    },
    async listByOpportunity(opportunityId) {
      const { results } = await db.prepare("SELECT * FROM quotes WHERE opportunity_id = ? ORDER BY CAST(SUBSTR(id, 3) AS INTEGER) LIMIT 50").bind(opportunityId).all<Row>();
      return results.map((r) => normalize({ ...JSON.parse(r.data), id: r.id, opportunityId: r.opportunity_id, status: r.status, submittedAt: r.submitted_at, updatedAt: r.updated_at }));
    },
  };
}

export function memoryQuoteStore(): QuoteStore {
  const m = new Map<string, Quote>();
  return {
    async get(id) { const q = m.get(id); return q ? structuredClone(q) : null; },
    async put(q) { m.set(q.id, structuredClone(q)); },
    async nextId() { return `Q-${Math.max(1042, ...[...m.keys()].map((k) => Number(k.slice(2)))) + 1}`; },
    async delete(id) { m.delete(id); },
    async listAll() {
      return [...m.values()].sort((a, b) => Number(b.id.slice(2)) - Number(a.id.slice(2))).map((q) => structuredClone(q));
    },
    async listByOpportunity(opportunityId) {
      return [...m.values()].filter((q) => q.opportunityId === opportunityId).sort((a, b) => Number(a.id.slice(2)) - Number(b.id.slice(2))).map((q) => structuredClone(q));
    },
  };
}
