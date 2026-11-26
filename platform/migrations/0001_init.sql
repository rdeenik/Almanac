-- Almanac registry schema (D1 `almanac`). Catalogs, packages, tokens and skills are files, not rows.
CREATE TABLE services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  owner_team TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  allowed_host TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL
);
CREATE TABLE service_versions (
  service_id TEXT NOT NULL REFERENCES services(id),
  version TEXT NOT NULL,
  manifest TEXT NOT NULL,
  manifest_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','deprecated','rejected')),
  replacement TEXT,
  validation_report TEXT NOT NULL,
  registered_at TEXT NOT NULL,
  PRIMARY KEY (service_id, version)
);
CREATE TABLE service_interfaces (
  service_id TEXT NOT NULL,
  version TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('a2ui','api','mcp','a2a')),
  descriptor_url TEXT,
  level TEXT NOT NULL CHECK (level IN ('validated','documented','listed')),
  descriptor TEXT,
  last_checked TEXT,
  ok INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (service_id, version, type)
);
CREATE TABLE service_health (
  service_id TEXT NOT NULL,
  version TEXT,
  checked_at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  latency_ms INTEGER,
  error TEXT
);
CREATE INDEX service_health_by_service ON service_health(service_id, checked_at DESC);
CREATE TABLE clients (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('app','service')),
  name TEXT,
  persona TEXT NOT NULL CHECK (persona IN ('partner','seller','customer')),
  scopes TEXT NOT NULL DEFAULT '[]',
  audiences TEXT NOT NULL DEFAULT '[]',
  sandbox INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE app_dependencies (
  app_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  service_version_range TEXT NOT NULL,
  renderer_version TEXT,
  tokens_version TEXT,
  theme TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (app_id, service_id)
);
CREATE TABLE credentials (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('builder','app','service','service_registration')),
  subject_id TEXT NOT NULL,
  prefix TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  last_used_at TEXT
);
CREATE INDEX credentials_by_subject ON credentials(subject_id, type);
CREATE TABLE builders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE domains (
  name TEXT PRIMARY KEY,
  owner TEXT NOT NULL
);
INSERT INTO domains (name, owner) VALUES ('sales', 'Sales platform');
CREATE TABLE audit_log (
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  subject TEXT,
  details TEXT
);
CREATE INDEX audit_log_by_time ON audit_log(at DESC);
-- Counters for D1-based rate limiting fallback (when the rate limiting binding is absent).
CREATE TABLE rate_counters (
  key TEXT NOT NULL,
  window TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (key, window)
);
