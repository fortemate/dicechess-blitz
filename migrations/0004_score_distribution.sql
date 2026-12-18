CREATE TABLE IF NOT EXISTS score_distribution (
  period INTEGER NOT NULL,
  score INTEGER NOT NULL,
  players INTEGER NOT NULL CHECK (players > 0),
  PRIMARY KEY (period, score)
) STRICT, WITHOUT ROWID;

CREATE INDEX IF NOT EXISTS leaderboard_points
  ON leaderboard_bests(period, score DESC, finished_ms, player_id);

CREATE TRIGGER IF NOT EXISTS leaderboard_insert
AFTER INSERT ON leaderboard_bests
BEGIN
  INSERT INTO score_distribution VALUES (NEW.period, NEW.score, 1)
    ON CONFLICT(period, score) DO UPDATE SET players = players + 1;
END;

CREATE TRIGGER IF NOT EXISTS leaderboard_delete
AFTER DELETE ON leaderboard_bests
BEGIN
  DELETE FROM score_distribution
    WHERE period = OLD.period AND score = OLD.score AND players = 1;
  UPDATE score_distribution SET players = players - 1
    WHERE period = OLD.period AND score = OLD.score;
END;

CREATE TRIGGER IF NOT EXISTS leaderboard_move
AFTER UPDATE OF score, period ON leaderboard_bests
WHEN OLD.score <> NEW.score OR OLD.period <> NEW.period
BEGIN
  DELETE FROM score_distribution
    WHERE period = OLD.period AND score = OLD.score AND players = 1;
  UPDATE score_distribution SET players = players - 1
    WHERE period = OLD.period AND score = OLD.score;
  INSERT INTO score_distribution VALUES (NEW.period, NEW.score, 1)
    ON CONFLICT(period, score) DO UPDATE SET players = players + 1;
END;

INSERT INTO score_distribution (period, score, players)
  SELECT period, score, COUNT(*) FROM leaderboard_bests GROUP BY period, score
  ON CONFLICT(period, score) DO UPDATE SET players = excluded.players;
