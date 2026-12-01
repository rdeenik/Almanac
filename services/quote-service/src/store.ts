import { DEMO_QUOTE_ID, DEMO_OPPORTUNITIES, FIELD_DEFAULTS } from "@purplestar/contracts";
import { DEFAULT_PRODUCT, LEGACY_PRODUCT_IDS } from "./products.js";

/** Default quote name: "<account> quote" (the demo quote is "Northwind refresh quote"). */
export const quoteNameFor = (opportunityId: string) => `${DEMO_OPPORTUNITIES.find((o) => o.id === opportunityId)?.account ?? opportunityId} quote`;

/** Quotes expire 30 days after they are created (a date, YYYY-MM-DD). */
export const expiresFrom = (iso: string) => new Date(Date.parse(iso) + 30 * 86400_000).toISOString().slice(0, 10);

/** The configuration fields added in 2.2, with their defaults (from the shared field registry). */
export const CONFIG_DEFAULTS = {
  capacityUnit: String(FIELD_DEFAULTS.capacityUnit), subscriptionLevel: String(FIELD_DEFAULTS.subscriptionLevel), siteType: String(FIELD_DEFAULTS.siteType),
  supportTier: String(FIELD_DEFAULTS.supportTier), provider: String(FIELD_DEFAULTS.provider), supportMode: String(FIELD_DEFAULTS.supportMode),
  deliveryOwner: String(FIELD_DEFAULTS.deliveryOwner), deliveryModel: String(FIELD_DEFAULTS.deliveryModel), installService: String(FIELD_DEFAULTS.installService),
  billingFrequency: String(FIELD_DEFAULTS.billingFrequency),
};

/**
 * Fill in what older rows lack. Rows from before 2.0 have no product or configuration fields; rows from before 2.2 have
 * none of the subscription, services and billing fields and store a 0-based step (marked by the missing `v: 2`).
 */
export function normalize(q: Partial<Quote> & Pick<Quote, "id" | "opportunityId" | "capacityTb" | "termMonths" | "workload" | "status" | "updatedAt">): Quote {
  const legacyStep = q.v !== 2;
  const step = Math.min(3, Math.max(1, (q.step ?? (legacyStep ? 0 : 1)) + (legacyStep ? 1 : 0)));
  return {
    ...CONFIG_DEFAULTS,
    options: [], submittedAt: null, createdBy: "unknown", connectivity: "ETH", dcPower: false, scheduleGenerated: false, competitorVendor: "", competitorModel: "", proposalUrl: "",
    ...q,
    v: 2, step,
    name: q.name ?? quoteNameFor(q.opportunityId),
    productId: q.productId ? LEGACY_PRODUCT_IDS[q.productId] ?? q.productId : DEFAULT_PRODUCT,
    // Option values from before the PurpleStar rename.
    ...Object.fromEntries((["subscriptionLevel", "provider", "supportMode", "deliveryOwner"] as const).filter((k) => typeof q[k] === "string" && /Tessera|TSP - /.test(q[k] as string))
      .map((k) => [k, (q[k] as string).replace("TSP - Tessera Service Provider", "PSP - PurpleStar Service Provider").replace(/Tessera/g, "PurpleStar")])),
    // Subscription levels from before Platinum and Bronze (…//Forever, …//Foundation).
    ...(typeof q.subscriptionLevel === "string" && /\/\/(Forever|Foundation)$/.test(q.subscriptionLevel) ? { subscriptionLevel: q.subscriptionLevel.endsWith("Foundation") ? "Bronze" : "Platinum" } : {}),
    expiresOn: q.expiresOn ?? expiresFrom(q.updatedAt || new Date().toISOString()),
  } as Quote;
}

export type QuoteStatus = "draft" | "pending" | "approved";
export interface Quote {
  /** Stored-shape version: 2 since sales.quote 2.2 (1-based steps). */
  v: 2;
  id: string;
  opportunityId: string;
  /** Quote name shown in the flow; defaults to "<account> quote". */
  name: string;
  productId: string;
  connectivity: "ETH" | "FC";
  dcPower: boolean;
  capacityTb: number;
  capacityUnit: string;
  workload: string;
  termMonths: number;
  subscriptionLevel: string;
  siteType: string;
  supportTier: string;
  provider: string;
  supportMode: string;
  deliveryOwner: string;
  deliveryModel: string;
  installService: string;
  billingFrequency: string;
  /** YYYY-MM-DD. */
  expiresOn: string;
  scheduleGenerated: boolean;
  /** The TCO dialog's comparison target (since 2.2); empty means the TCO service's default. */
  competitorVendor: string;
  competitorModel: string;
  /** The customer proposal's capability URL (set by sales.proposal with the caller's token); empty until created. */
  proposalUrl: string;
  /** Capacity points offered as options (TB). Kept for quote.setOptions; the flow no longer shows them. */
  options: number[];
  /** 1 Catalog, 2 Configure, 3 Quote Builder. */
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

export const seedQuote = (now = new Date().toISOString()): Quote => normalize({
  v: 2, id: DEMO_QUOTE_ID, opportunityId: "006-8KX2", name: "Northwind refresh quote", productId: DEFAULT_PRODUCT, connectivity: "ETH", dcPower: false, capacityTb: 350, workload: "vmware", termMonths: 36,
  options: [200, 350, 500], step: 1, status: "draft", submittedAt: null, updatedAt: now, createdBy: "seed",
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
