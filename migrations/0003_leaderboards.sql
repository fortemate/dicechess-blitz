CREATE TABLE IF NOT EXISTS leaderboard_names (
  player_id TEXT PRIMARY KEY NOT NULL REFERENCES players(id),
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 16),
  name_key TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE IF NOT EXISTS leaderboard_bests (
  period INTEGER NOT NULL,
  player_id TEXT NOT NULL REFERENCES leaderboard_names(player_id) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK (score > 0),
  kings INTEGER NOT NULL,
  perfect INTEGER NOT NULL,
  skipped INTEGER NOT NULL,
  finished_ms INTEGER NOT NULL,
  PRIMARY KEY (period, player_id)
) STRICT;

CREATE INDEX IF NOT EXISTS leaderboard_order
  ON leaderboard_bests(period,score DESC,kings DESC,skipped,finished_ms,player_id);
