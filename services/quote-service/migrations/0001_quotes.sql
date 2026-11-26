-- Quote service data (D1 `quotes`), owned by sales.quote only.
CREATE TABLE quotes (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL,
  data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','approved')),
  submitted_at TEXT,
  updated_at TEXT NOT NULL
);
