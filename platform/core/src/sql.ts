/** Minimal SQL interface. Cloudflare: D1. Node tests and local scripts: in-memory SQLite (node:sqlite). */
export interface Sql {
  all<T = Record<string, unknown>>(query: string, ...params: unknown[]): Promise<T[]>;
  first<T = Record<string, unknown>>(query: string, ...params: unknown[]): Promise<T | null>;
  run(query: string, ...params: unknown[]): Promise<{ changes: number }>;
}

export function d1Sql(db: D1Database): Sql {
  return {
    async all<T>(q: string, ...p: unknown[]) { return (await db.prepare(q).bind(...p).all<T>()).results; },
    async first<T>(q: string, ...p: unknown[]) { return (await db.prepare(q).bind(...p).first<T>()) ?? null; },
    async run(q: string, ...p: unknown[]) { const r = await db.prepare(q).bind(...p).run(); return { changes: r.meta.changes ?? 0 }; },
  };
}
