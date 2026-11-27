// Service versions, interfaces, health and app dependencies (D1 `almanac`).
import type { Sql } from "./sql.js";
import { cmpVersion } from "./files.js";

export type InterfaceType = "a2ui" | "api" | "mcp" | "a2a";
export type InterfaceLevel = "validated" | "documented" | "listed";
export interface ServiceVersionRow {
  service_id: string; version: string; manifest: string; manifest_sha256: string;
  status: "active" | "deprecated" | "rejected"; replacement: string | null; validation_report: string; registered_at: string;
}
export interface InterfaceRow { service_id: string; version: string; type: InterfaceType; descriptor_url: string | null; level: InterfaceLevel; descriptor: string | null; last_checked: string | null; ok: number }
export interface HealthRow { service_id: string; version: string | null; checked_at: string; ok: number; latency_ms: number | null; error: string | null }
export interface DependencyRow { app_id: string; service_id: string; service_version_range: string; renderer_version: string | null; tokens_version: string | null; theme: string | null; updated_at: string }

export class ServiceStore {
  constructor(readonly sql: Sql, private clock: () => number = Date.now) {}
  private now() { return new Date(this.clock()).toISOString(); }

  versions(serviceId: string) {
    return this.sql.all<ServiceVersionRow>("SELECT * FROM service_versions WHERE service_id = ?", serviceId).then((r) => r.sort((a, b) => cmpVersion(b.version, a.version)));
  }
  version(serviceId: string, version: string) {
    return this.sql.first<ServiceVersionRow>("SELECT * FROM service_versions WHERE service_id = ? AND version = ?", serviceId, version);
  }
  /** Latest active version (deprecated versions still resolve when pinned, but are not "latest"). */
  async latestActive(serviceId: string) {
    return (await this.versions(serviceId)).find((v) => v.status === "active") ?? null;
  }
  /** Latest active version of every service that has one. */
  async allLatestActive() {
    const rows = await this.sql.all<ServiceVersionRow>("SELECT v.* FROM service_versions v JOIN services s ON s.id = v.service_id WHERE v.status = 'active' AND s.status = 'active'");
    const best = new Map<string, ServiceVersionRow>();
    for (const r of rows) { const b = best.get(r.service_id); if (!b || cmpVersion(r.version, b.version) > 0) best.set(r.service_id, r); }
    return [...best.values()].sort((a, b) => a.service_id.localeCompare(b.service_id));
  }
  async insertVersion(v: Omit<ServiceVersionRow, "registered_at">) {
    await this.sql.run(
      "INSERT INTO service_versions (service_id, version, manifest, manifest_sha256, status, replacement, validation_report, registered_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      v.service_id, v.version, v.manifest, v.manifest_sha256, v.status, v.replacement, v.validation_report, this.now(),
    );
  }
  async deprecate(serviceId: string, version: string, replacement: string | null) {
    return this.sql.run("UPDATE service_versions SET status = 'deprecated', replacement = ? WHERE service_id = ? AND version = ? AND status = 'active'", replacement, serviceId, version);
  }

  async replaceInterfaces(serviceId: string, version: string, rows: Omit<InterfaceRow, "service_id" | "version" | "last_checked">[]) {
    await this.sql.run("DELETE FROM service_interfaces WHERE service_id = ? AND version = ?", serviceId, version);
    for (const r of rows) {
      await this.sql.run("INSERT INTO service_interfaces (service_id, version, type, descriptor_url, level, descriptor, last_checked, ok) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        serviceId, version, r.type, r.descriptor_url, r.level, r.descriptor, this.now(), r.ok);
    }
  }
  interfaces(serviceId: string, version: string) {
    return this.sql.all<InterfaceRow>("SELECT * FROM service_interfaces WHERE service_id = ? AND version = ? ORDER BY type", serviceId, version);
  }
  allInterfaces() { return this.sql.all<InterfaceRow>("SELECT * FROM service_interfaces"); }

  async recordHealth(h: Omit<HealthRow, "checked_at">) {
    await this.sql.run("INSERT INTO service_health (service_id, version, checked_at, ok, latency_ms, error) VALUES (?, ?, ?, ?, ?, ?)", h.service_id, h.version, this.now(), h.ok, h.latency_ms, h.error);
    // Keep the table small: the last 20 checks per service.
    await this.sql.run("DELETE FROM service_health WHERE service_id = ? AND rowid NOT IN (SELECT rowid FROM service_health WHERE service_id = ? ORDER BY checked_at DESC LIMIT 20)", h.service_id, h.service_id);
  }
  latestHealth(serviceId: string) {
    return this.sql.first<HealthRow>("SELECT * FROM service_health WHERE service_id = ? ORDER BY checked_at DESC, rowid DESC LIMIT 1", serviceId);
  }

  consumers(serviceId: string) { return this.sql.all<DependencyRow>("SELECT * FROM app_dependencies WHERE service_id = ? ORDER BY app_id", serviceId); }
  dependenciesOf(appId: string) { return this.sql.all<DependencyRow>("SELECT * FROM app_dependencies WHERE app_id = ? ORDER BY service_id", appId); }
  async setDependencies(appId: string, deps: Omit<DependencyRow, "app_id" | "updated_at">[]) {
    await this.sql.run("DELETE FROM app_dependencies WHERE app_id = ?", appId);
    for (const d of deps) {
      await this.sql.run("INSERT INTO app_dependencies (app_id, service_id, service_version_range, renderer_version, tokens_version, theme, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        appId, d.service_id, d.service_version_range, d.renderer_version, d.tokens_version, d.theme, this.now());
    }
  }
}
