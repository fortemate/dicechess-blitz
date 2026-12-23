CREATE TABLE IF NOT EXISTS campaign_metrics (
  day TEXT NOT NULL,
  campaign TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('visit','start','finish','replay')),
  total INTEGER NOT NULL CHECK (total > 0),
  PRIMARY KEY (day, campaign, event)
) STRICT, WITHOUT ROWID;
