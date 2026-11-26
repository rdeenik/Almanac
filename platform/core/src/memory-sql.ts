// In-memory SQLite for Node tests. Not imported by Worker code.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { Sql } from "./sql.js";

export function memorySql(migrationsDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../migrations")): Sql & { db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) db.exec(readFileSync(resolve(migrationsDir, f), "utf8"));
  const norm = (p: unknown[]) => p.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v)) as never[];
  return {
    db,
    async all<T>(q: string, ...p: unknown[]) { return db.prepare(q).all(...norm(p)) as T[]; },
    async first<T>(q: string, ...p: unknown[]) { return (db.prepare(q).get(...norm(p)) as T) ?? null; },
    async run(q: string, ...p: unknown[]) { const r = db.prepare(q).run(...norm(p)); return { changes: Number(r.changes) }; },
  };
}
