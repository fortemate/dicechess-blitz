ALTER TABLE shared_results ADD COLUMN missed INTEGER CHECK (missed >= 0);

ALTER TABLE verified_runs ADD COLUMN missed INTEGER CHECK (missed >= 0);
