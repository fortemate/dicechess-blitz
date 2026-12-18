CREATE TABLE IF NOT EXISTS shared_results (
  id TEXT PRIMARY KEY NOT NULL,
  score INTEGER NOT NULL,
  kings INTEGER NOT NULL CHECK (kings >= 0),
  perfect INTEGER NOT NULL CHECK (perfect BETWEEN 0 AND kings),
  skipped INTEGER NOT NULL CHECK (skipped >= 0),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (score BETWEEN kings + 2 * perfect AND 2 * kings + perfect)
) STRICT;

CREATE INDEX IF NOT EXISTS shared_results_created_at ON shared_results(created_at);
