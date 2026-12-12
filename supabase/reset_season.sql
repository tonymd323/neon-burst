-- Neon Burst: Start a New Season (S2) in Supabase
-- Run this once in Supabase Dashboard -> SQL Editor.
-- Keeps all registered player accounts & usernames intact, while wiping historical leaderboard scores
-- and resetting Crisis Tier unlocks back to Tier I for fair competition under the rebalanced rules.

-- Optional: archive S1 leaderboard before wiping (uncomment if you want to keep a historical snapshot)
-- create table if not exists public.leaderboard_scores_s1_archive as
--   select *, now() as archived_at from public.leaderboard_scores;

truncate table public.leaderboard_scores;
update public.profiles set unlocked_tier = 1;
