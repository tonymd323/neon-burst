CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  unlocked_tier INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leaderboard_scores (
  user_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  best_score INTEGER NOT NULL,
  best_wave INTEGER NOT NULL,
  crisis_tier INTEGER NOT NULL DEFAULT 1,
  starter_core TEXT NOT NULL DEFAULT '',
  top_perks TEXT NOT NULL DEFAULT '',
  max_combo INTEGER NOT NULL DEFAULT 0,
  victory INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, mode)
);

CREATE INDEX IF NOT EXISTS idx_leaderboard_mode_score
ON leaderboard_scores (mode, best_score DESC, best_wave DESC, updated_at ASC);
