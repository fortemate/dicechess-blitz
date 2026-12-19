CREATE TABLE IF NOT EXISTS daily_challenges (
  day TEXT PRIMARY KEY NOT NULL CHECK (length(day) = 10),
  version TEXT NOT NULL CHECK (length(version) > 0),
  seed INTEGER NOT NULL CHECK (seed BETWEEN 0 AND 4294967295)
) STRICT;

CREATE TABLE IF NOT EXISTS daily_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  day TEXT NOT NULL REFERENCES daily_challenges(day),
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  started_ms INTEGER NOT NULL,
  finished_ms INTEGER,
  journal_hash TEXT,
  score INTEGER,
  kings INTEGER,
  perfect INTEGER,
  skipped INTEGER,
  missed INTEGER,
  UNIQUE (player_id, day),
  CHECK ((finished_ms IS NULL AND journal_hash IS NULL AND score IS NULL
          AND kings IS NULL AND perfect IS NULL AND skipped IS NULL AND missed IS NULL)
    OR (finished_ms IS NOT NULL AND journal_hash IS NOT NULL AND score IS NOT NULL
          AND kings IS NOT NULL AND perfect IS NOT NULL AND skipped IS 0 AND missed IS NOT NULL
          AND perfect BETWEEN 0 AND kings AND missed >= 0
          AND score BETWEEN kings + 2 * perfect AND 2 * kings + perfect))
) STRICT;

CREATE INDEX IF NOT EXISTS daily_attempts_pending ON daily_attempts(started_ms)
  WHERE finished_ms IS NULL;
