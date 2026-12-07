import { generateSecret, hashSecret, secretPrefixOf, type SecretPrefix } from "@purplestar/auth";
import type { Persona } from "@purplestar/contracts";
import type { Sql } from "./sql.js";

export type CredentialType = "builder" | "app" | "service" | "service_registration";
const PREFIX: Record<CredentialType, SecretPrefix> = { builder: "bld", app: "app", service: "app", service_registration: "svc" };
export const DEFAULT_TTL_DAYS: Record<CredentialType, number> = { builder: 30, app: 90, service: 90, service_registration: 90 };
export const SANDBOX_TTL_DAYS = 14;
export const ROTATION_GRACE_HOURS = 24;
export const EXPIRY_WARNING_DAYS = 14;

export interface Client {
  id: string;
  type: "app" | "service";
  name: string | null;
  persona: Persona;
  scopes: string[];
  audiences: string[];
  sandbox: boolean;
  status: "active" | "suspended";
  /** Where the app is opened (https, or http on localhost). Apps only; null when not set. */
  url: string | null;
  created_by: string;
  created_at: string;
}
export interface Credential {
  id: string; type: CredentialType; subject_id: string; prefix: string; created_by: string; created_at: string;
  expires_at: string; revoked_at: string | null; last_used_at: string | null;
}

const nowIso = (now = Date.now()) => new Date(now).toISOString();
const addDays = (days: number, now = Date.now()) => new Date(now + days * 86400_000).toISOString();

type ClientRow = Omit<Client, "scopes" | "audiences" | "sandbox" | "url"> & { scopes: string; audiences: string; sandbox: number; url?: string | null };
const toClient = (r: ClientRow): Client => ({ ...r, scopes: JSON.parse(r.scopes), audiences: JSON.parse(r.audiences), sandbox: !!r.sandbox, url: r.url ?? null });

/** An app's URL: absolute https (http only on localhost), no credentials, at most 300 characters. Empty means none. */
export function appUrl(raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim();
  if (!v) return null;
  let u: URL;
  try { u = new URL(v); } catch { throw new RegistryError(400, "App URL must be an absolute URL"); }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (!(u.protocol === "https:" || (u.protocol === "http:" && local))) throw new RegistryError(400, "App URL must use https (http only on localhost)");
  if (u.username || u.password) throw new RegistryError(400, "App URL must not contain credentials");
  if (u.href.length > 300) throw new RegistryError(400, "App URL is too long");
  return u.href;
}

export class Registry {
  constructor(readonly sql: Sql, private clock: () => number = Date.now) {}

  // ---- audit ----
  async audit(actor: string, action: string, subject: string | null, details?: Record<string, unknown>) {
    await this.sql.run("INSERT INTO audit_log (at, actor, action, subject, details) VALUES (?, ?, ?, ?, ?)", nowIso(this.clock()), actor, action, subject, details ? JSON.stringify(details) : null);
  }
  listAudit(limit = 200) {
    return this.sql.all<{ at: string; actor: string; action: string; subject: string | null; details: string | null }>("SELECT * FROM audit_log ORDER BY at DESC, rowid DESC LIMIT ?", limit);
  }

  // ---- clients ----
  async getClient(id: string): Promise<Client | null> {
    const r = await this.sql.first<ClientRow>("SELECT * FROM clients WHERE id = ?", id);
    return r ? toClient(r) : null;
  }
  async listClients(): Promise<Client[]> {
    return (await this.sql.all<ClientRow>("SELECT * FROM clients ORDER BY id")).map(toClient);
  }
  async createClient(c: Omit<Client, "created_at" | "status" | "url"> & { status?: Client["status"]; url?: string | null }, actor: string) {
    if (await this.getClient(c.id)) throw new RegistryError(409, `Client ${c.id} already exists`);
    await this.sql.run(
      "INSERT INTO clients (id, type, name, persona, scopes, audiences, sandbox, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      c.id, c.type, c.name, c.persona, JSON.stringify(c.scopes), JSON.stringify(c.audiences), c.sandbox ? 1 : 0, c.status ?? "active", c.created_by, nowIso(this.clock()),
    );
    // Separate statement, so databases without the url column (migration 0002) keep working until one is set.
    const url = appUrl(c.url);
    if (url) await this.sql.run("UPDATE clients SET url = ? WHERE id = ?", url, c.id);
    await this.audit(actor, "client.create", c.id, { type: c.type, persona: c.persona, scopes: c.scopes, audiences: c.audiences, sandbox: c.sandbox, ...(url ? { url } : {}) });
  }
  async updateClient(id: string, patch: Partial<Pick<Client, "persona" | "scopes" | "audiences" | "sandbox" | "status" | "name" | "url">>, actor: string) {
    const c = await this.getClient(id);
    if (!c) throw new RegistryError(404, `Client ${id} not found`);
    if ("url" in patch) patch = { ...patch, url: appUrl(patch.url) }; // validate before anything is written
    const n = { ...c, ...patch };
    await this.sql.run("UPDATE clients SET persona = ?, scopes = ?, audiences = ?, sandbox = ?, status = ?, name = ? WHERE id = ?", n.persona, JSON.stringify(n.scopes), JSON.stringify(n.audiences), n.sandbox ? 1 : 0, n.status, n.name, id);
    if ("url" in patch && patch.url !== c.url) await this.sql.run("UPDATE clients SET url = ? WHERE id = ?", patch.url, id);
    await this.audit(actor, "client.update", id, patch);
  }

  // ---- credentials ----
  /** Issue a credential. Returns the secret exactly once; only its hash and first 8 characters are stored. */
  async issueCredential(type: CredentialType, subjectId: string, actor: string, ttlDays = DEFAULT_TTL_DAYS[type]): Promise<{ secret: string; credential: Credential }> {
    const secret = generateSecret(PREFIX[type]);
    const credential: Credential = {
      id: crypto.randomUUID(), type, subject_id: subjectId, prefix: secretPrefixOf(secret), created_by: actor,
      created_at: nowIso(this.clock()), expires_at: addDays(ttlDays, this.clock()), revoked_at: null, last_used_at: null,
    };
    await this.sql.run(
      "INSERT INTO credentials (id, type, subject_id, prefix, hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      credential.id, type, subjectId, credential.prefix, await hashSecret(secret), actor, credential.created_at, credential.expires_at,
    );
    await this.audit(actor, "credential.issue", subjectId, { type, prefix: credential.prefix, expires_at: credential.expires_at });
    return { secret, credential };
  }

  /** Check a presented secret. Updates last_used_at and writes an audit entry by prefix. */
  async verifyCredential(secret: string, types: CredentialType[], subjectId?: string): Promise<Credential | null> {
    if (!secret || secret.length > 200) return null;
    const row = await this.sql.first<Credential & { hash: string }>("SELECT * FROM credentials WHERE hash = ?", await hashSecret(secret));
    const now = this.clock();
    if (!row || !types.includes(row.type) || row.revoked_at || Date.parse(row.expires_at) <= now) return null;
    if (subjectId !== undefined && row.subject_id !== subjectId) return null;
    await this.sql.run("UPDATE credentials SET last_used_at = ? WHERE id = ?", nowIso(now), row.id);
    await this.audit(row.prefix, "credential.use", row.subject_id, { type: row.type });
    // A newer credential in use supersedes every older one for the same subject and type: they are revoked at
    // once instead of lingering until their grace period or expiry ends.
    const superseded = await this.sql.all<{ id: string; prefix: string }>(
      "SELECT id, prefix FROM credentials WHERE subject_id = ? AND type = ? AND revoked_at IS NULL AND id != ? AND created_at < ?",
      row.subject_id, row.type, row.id, row.created_at,
    );
    if (superseded.length) {
      for (const old of superseded) await this.sql.run("UPDATE credentials SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", nowIso(now), old.id);
      await this.audit(row.prefix, "credential.superseded", row.subject_id, { type: row.type, revoked: superseded.map((o) => o.prefix) });
    }
    const { hash: _h, ...cred } = row;
    return cred;
  }

  listCredentials(subjectId?: string) {
    return subjectId
      ? this.sql.all<Credential>("SELECT id, type, subject_id, prefix, created_by, created_at, expires_at, revoked_at, last_used_at FROM credentials WHERE subject_id = ? ORDER BY created_at DESC", subjectId)
      : this.sql.all<Credential>("SELECT id, type, subject_id, prefix, created_by, created_at, expires_at, revoked_at, last_used_at FROM credentials ORDER BY created_at DESC");
  }

  /** Issue a new secret. Older ones of the same type stay valid until the new one is first used, at most 24 hours. */
  async rotateCredential(type: CredentialType, subjectId: string, actor: string) {
    const graceEnd = new Date(this.clock() + ROTATION_GRACE_HOURS * 3600_000).toISOString();
    await this.sql.run("UPDATE credentials SET expires_at = ? WHERE subject_id = ? AND type = ? AND revoked_at IS NULL AND expires_at > ?", graceEnd, subjectId, type, graceEnd);
    await this.audit(actor, "credential.rotate", subjectId, { type, old_valid_until: graceEnd });
    return this.issueCredential(type, subjectId, actor);
  }

  /** Remove a client: its credentials are revoked (rows kept for the audit trail), its dependencies and the client row go. */
  async deleteClient(id: string, actor: string) {
    const c = await this.getClient(id);
    if (!c) throw new RegistryError(404, `Client ${id} not found`);
    await this.sql.run("UPDATE credentials SET revoked_at = ? WHERE subject_id = ? AND revoked_at IS NULL", nowIso(this.clock()), id);
    await this.sql.run("DELETE FROM app_dependencies WHERE app_id = ?", id);
    await this.sql.run("DELETE FROM clients WHERE id = ?", id);
    await this.audit(actor, "client.delete", id, { type: c.type, sandbox: c.sandbox });
  }
  /** Last check-in per app or service: the latest use of any of its credentials (tokens, registration). */
  async lastSeen(): Promise<Record<string, string>> {
    const rows = await this.sql.all<{ subject_id: string; at: string }>("SELECT subject_id, MAX(last_used_at) AS at FROM credentials WHERE last_used_at IS NOT NULL GROUP BY subject_id");
    return Object.fromEntries(rows.map((r) => [r.subject_id, r.at]));
  }
  async revokeCredential(id: string, actor: string) {
    const c = await this.sql.first<Credential>("SELECT * FROM credentials WHERE id = ?", id);
    if (!c) throw new RegistryError(404, "Credential not found");
    await this.sql.run("UPDATE credentials SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL", nowIso(this.clock()), id);
    await this.audit(actor, "credential.revoke", c.subject_id, { type: c.type, prefix: c.prefix });
  }

  /** Credentials expiring within the warning window (default 14 days). */
  expiringSoon() {
    return this.sql.all<Credential>("SELECT id, type, subject_id, prefix, expires_at FROM credentials WHERE revoked_at IS NULL AND expires_at > ? AND expires_at < ? ORDER BY expires_at", nowIso(this.clock()), addDays(EXPIRY_WARNING_DAYS, this.clock()));
  }

  // ---- builders ----
  listBuilders() { return this.sql.all<{ id: string; name: string; email: string; status: string; created_at: string }>("SELECT * FROM builders ORDER BY created_at"); }
  getBuilder(id: string) { return this.sql.first<{ id: string; name: string; email: string; status: string }>("SELECT * FROM builders WHERE id = ?", id); }
  async createBuilder(b: { id: string; name: string; email: string }, actor: string) {
    if (await this.getBuilder(b.id)) throw new RegistryError(409, `Builder ${b.id} already exists`);
    await this.sql.run("INSERT INTO builders (id, name, email, status, created_by, created_at) VALUES (?, ?, ?, 'active', ?, ?)", b.id, b.name, b.email.toLowerCase(), actor, nowIso(this.clock()));
    await this.audit(actor, "builder.create", b.id, { name: b.name });
  }

  async setBuilderStatus(id: string, status: "active" | "suspended", actor: string) {
    if (!(await this.getBuilder(id))) throw new RegistryError(404, `No builder ${id}`);
    await this.sql.run("UPDATE builders SET status = ? WHERE id = ?", status, id);
    await this.audit(actor, `builder.${status === "active" ? "activate" : "suspend"}`, id);
  }
  /** The builder's sandbox apps (promoted apps belong to their team and are not counted). */
  async sandboxAppsOf(id: string): Promise<Client[]> {
    return (await this.listClients()).filter((c) => c.sandbox && c.created_by === `builder:${id}`);
  }
  /**
   * Remove a builder. Only a suspended builder can be removed, so it is always a deliberate second step. Their keys are
   * revoked (rows kept for the audit trail) and their sandbox apps are deleted. Their MCP sign-ins end on the next
   * call, because every call re-checks the builder. The audit log keeps everything they did.
   */
  async deleteBuilder(id: string, actor: string) {
    const b = await this.getBuilder(id);
    if (!b) throw new RegistryError(404, `No builder ${id}`);
    if (b.status !== "suspended") throw new RegistryError(409, `Suspend ${id} before removing them`);
    const apps = await this.sandboxAppsOf(id);
    for (const a of apps) await this.deleteClient(a.id, actor);
    await this.sql.run("UPDATE credentials SET revoked_at = ? WHERE subject_id = ? AND type = 'builder' AND revoked_at IS NULL", nowIso(this.clock()), id);
    await this.sql.run("DELETE FROM builders WHERE id = ?", id);
    await this.audit(actor, "builder.delete", id, { email: b.email, sandbox_apps: apps.map((a) => a.id) });
  }

  // ---- services ----
  listServices() { return this.sql.all<ServiceRow>("SELECT * FROM services ORDER BY id"); }
  getService(id: string) { return this.sql.first<ServiceRow>("SELECT * FROM services WHERE id = ?", id); }
  listDomains() { return this.sql.all<{ name: string; owner: string }>("SELECT * FROM domains ORDER BY name"); }
  async addDomain(name: string, owner: string, actor: string) {
    if (!/^[a-z][a-z0-9]{1,30}$/.test(name)) throw new RegistryError(400, "A domain is lowercase letters and digits, for example sales");
    if (await this.sql.first("SELECT name FROM domains WHERE name = ?", name)) throw new RegistryError(409, `Domain ${name} already exists`);
    await this.sql.run("INSERT INTO domains (name, owner) VALUES (?, ?)", name, owner);
    await this.audit(actor, "domain.add", name, { owner });
  }
  async createService(s: Omit<ServiceRow, "status" | "created_at">, actor: string) {
    const domain = s.id.split(".")[0];
    if (!(await this.sql.first("SELECT name FROM domains WHERE name = ?", domain))) throw new RegistryError(400, `Domain ${domain} is not on the allowed list`);
    if (await this.getService(s.id)) throw new RegistryError(409, `Service ${s.id} already exists`);
    await this.sql.run("INSERT INTO services (id, name, domain, owner_team, contact_email, allowed_host, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'active', ?)", s.id, s.name, domain, s.owner_team, s.contact_email, s.allowed_host.toLowerCase(), nowIso(this.clock()));
    await this.audit(actor, "service.create", s.id, { allowed_host: s.allowed_host });
  }
  async setServiceStatus(id: string, status: "active" | "suspended", actor: string) {
    await this.sql.run("UPDATE services SET status = ? WHERE id = ?", status, id);
    await this.audit(actor, `service.${status === "active" ? "activate" : "suspend"}`, id);
  }
  async updateServiceHost(id: string, host: string, actor: string) {
    await this.sql.run("UPDATE services SET allowed_host = ? WHERE id = ?", host.toLowerCase(), id);
    await this.audit(actor, "service.update_host", id, { allowed_host: host });
  }
}

export interface ServiceRow { id: string; name: string; domain: string; owner_team: string; contact_email: string; allowed_host: string; status: "active" | "suspended"; created_at: string }

export class RegistryError extends Error {
  constructor(readonly status: 400 | 401 | 403 | 404 | 409 | 422 | 429, message: string) { super(message); }
}
