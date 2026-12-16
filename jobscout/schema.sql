-- JobScout SQLite schema: postings inventory with status tracking
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  url TEXT NOT NULL,
  posted_at TEXT,
  location_tags TEXT,
  salary_min INTEGER,
  salary_max INTEGER,
  salary_text TEXT,
  tags TEXT,               -- JSON array of lowercase tags
  score INTEGER DEFAULT 0,
  reasons TEXT,            -- JSON array
  profile_scores TEXT,     -- JSON: {"ai-engineer":49,"fullstack-engineer":37,...}
  relevant INTEGER DEFAULT 0,
  applied INTEGER DEFAULT 0,
  status TEXT DEFAULT 'discovered', -- discovered | relevant | applied | rejected | expired | closed
  ui_description TEXT,
  ui_screenshot TEXT
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_fresh ON jobs(posted_at) WHERE posted_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS scan_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ran_at TEXT NOT NULL,
  added INTEGER,
  updated INTEGER,
  rejected_region INTEGER,
  ui_crawled INTEGER,
  sources_ok TEXT,
  sources_failed TEXT
);
