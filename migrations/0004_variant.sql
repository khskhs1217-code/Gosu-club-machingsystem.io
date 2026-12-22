ALTER TABLE requests ADD COLUMN variant TEXT NOT NULL DEFAULT 'standard';
ALTER TABLE requests ADD COLUMN variant_label TEXT NOT NULL DEFAULT '일반 체스';
ALTER TABLE requests ADD COLUMN rating_source TEXT NOT NULL DEFAULT '';
