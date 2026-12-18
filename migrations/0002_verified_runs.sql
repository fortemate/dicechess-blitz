CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY NOT NULL,
  credential_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER DEFAULT (unixepoch('now','+1 day'))
) STRICT;

CREATE TABLE IF NOT EXISTS verified_runs (
  id TEXT PRIMARY KEY NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id),
  version TEXT NOT NULL,
  seed INTEGER NOT NULL CHECK (seed BETWEEN 0 AND 4294967295),
  started_ms INTEGER NOT NULL,
  finished_ms INTEGER,
  journal_hash TEXT,
  score INTEGER,
  kings INTEGER,
  perfect INTEGER,
  skipped INTEGER,
  link TEXT UNIQUE,
  linked_at INTEGER,
  CHECK ((finished_ms IS NULL AND journal_hash IS NULL AND score IS NULL
          AND kings IS NULL AND perfect IS NULL AND skipped IS NULL)
    OR (finished_ms IS NOT NULL AND journal_hash IS NOT NULL AND score IS NOT NULL
          AND kings IS NOT NULL AND perfect IS NOT NULL AND skipped IS NOT NULL
          AND perfect BETWEEN 0 AND kings AND skipped >= 0
          AND score BETWEEN kings + 2 * perfect AND 2 * kings + perfect)),
  CHECK ((link IS NULL AND linked_at IS NULL)
    OR (link IS NOT NULL AND linked_at IS NOT NULL AND finished_ms IS NOT NULL))
) STRICT;

CREATE INDEX IF NOT EXISTS verified_runs_owner ON verified_runs(player_id);
CREATE INDEX IF NOT EXISTS verified_runs_pending ON verified_runs(started_ms) WHERE finished_ms IS NULL;
CREATE INDEX IF NOT EXISTS players_expiry ON players(expires_at) WHERE expires_at IS NOT NULL;
