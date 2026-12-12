-- Neon Burst: Supabase schema (accounts, leaderboard, anti-cheat RPCs)
-- Run this whole file once in Supabase Dashboard -> SQL Editor.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  unlocked_tier int not null default 1 check (unlocked_tier between 1 and 5),
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create table if not exists public.leaderboard_scores (
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('roguelite', 'zen')),
  best_score bigint not null,
  best_wave int not null,
  crisis_tier int not null default 1,
  starter_core text not null default '',
  top_perks text not null default '',
  max_combo int not null default 0,
  victory boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, mode)
);
create index if not exists leaderboard_mode_score_idx
  on public.leaderboard_scores (mode, best_score desc, best_wave desc, updated_at asc);

alter table public.profiles enable row level security;
alter table public.leaderboard_scores enable row level security;
-- No direct table access for clients: everything goes through the RPC functions below.

-- Create the profile row when a user signs up (username comes from sign-up metadata).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  uname text := new.raw_user_meta_data->>'username';
begin
  if uname is null or uname !~ '^[A-Za-z0-9_一-龥-]{2,16}$' then
    raise exception '昵称需为 2~16 位中英文、数字或下划线';
  end if;
  insert into public.profiles (id, username) values (new.id, uname);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Internal helper: rank info for one user in one mode.
create or replace function public.nb_my_rank(p_user uuid, p_mode text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  mine public.leaderboard_scores%rowtype;
  ahead int;
  above bigint;
begin
  select * into mine from public.leaderboard_scores where user_id = p_user and mode = p_mode;
  if not found then return null; end if;

  select count(*) into ahead from public.leaderboard_scores s
   where s.mode = p_mode and (
     s.best_score > mine.best_score
     or (s.best_score = mine.best_score and s.best_wave > mine.best_wave)
     or (s.best_score = mine.best_score and s.best_wave = mine.best_wave and s.updated_at < mine.updated_at));

  select s.best_score into above from public.leaderboard_scores s
   where s.mode = p_mode and (
     s.best_score > mine.best_score
     or (s.best_score = mine.best_score and s.best_wave > mine.best_wave)
     or (s.best_score = mine.best_score and s.best_wave = mine.best_wave and s.updated_at < mine.updated_at))
   order by s.best_score asc, s.best_wave asc, s.updated_at desc limit 1;

  return jsonb_build_object(
    'rank', ahead + 1,
    'bestScore', mine.best_score,
    'bestWave', mine.best_wave,
    'crisisTier', mine.crisis_tier,
    'starterCore', mine.starter_core,
    'topPerks', mine.top_perks,
    'gapToAbove', case when above is null then null else above - mine.best_score end
  );
end $$;
revoke all on function public.nb_my_rank(uuid, text) from public, anon, authenticated;

-- Profile + best scores; optionally raises unlocked tier from guest progress.
create or replace function public.nb_sync_profile(p_guest_tier int default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  rb bigint; zb bigint;
begin
  if uid is null then return jsonb_build_object('error', '未登录'); end if;
  update public.profiles
     set unlocked_tier = greatest(unlocked_tier, least(5, greatest(1, coalesce(p_guest_tier, 1))))
   where id = uid returning * into prof;
  if not found then return jsonb_build_object('error', '账号资料缺失'); end if;
  select coalesce(max(best_score), 0) into rb from public.leaderboard_scores where user_id = uid and mode = 'roguelite';
  select coalesce(max(best_score), 0) into zb from public.leaderboard_scores where user_id = uid and mode = 'zen';
  return jsonb_build_object(
    'id', prof.id, 'username', prof.username, 'unlockedTier', prof.unlocked_tier,
    'bestScores', jsonb_build_object('roguelite', rb, 'zen', zb));
end $$;
revoke all on function public.nb_sync_profile(int) from public, anon;
grant execute on function public.nb_sync_profile(int) to authenticated;

-- Score submission with plausibility (anti-cheat) checks.
create or replace function public.nb_submit_score(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  v_mode text := p->>'mode';
  v_score bigint;
  v_wave int;
  v_tier int;
  v_combo int;
  v_dur int;
  v_victory boolean := coalesce((p->>'victory')::boolean, false);
  v_core text := coalesce(p->>'starterCore', '');
  v_perks text := left(coalesce(p->>'topPerks', ''), 48);
  tier_factor numeric;
  max_score numeric;
  min_dur int;
  existing public.leaderboard_scores%rowtype;
  new_pb boolean := false;
  next_unlock int;
  best_s bigint; best_w int;
  rank_info jsonb;
begin
  if uid is null then return jsonb_build_object('accepted', false, 'error', '请先登录后上传战绩'); end if;
  select * into prof from public.profiles where id = uid;
  if not found then return jsonb_build_object('accepted', false, 'error', '账号资料缺失'); end if;

  if v_mode not in ('roguelite', 'zen') then
    return jsonb_build_object('accepted', false, 'error', '无效的游戏模式');
  end if;
  v_score := floor(coalesce((p->>'score')::numeric, -1));
  v_wave := floor(coalesce((p->>'wave')::numeric, 0));
  v_tier := floor(coalesce((p->>'crisisTier')::numeric, 1));
  v_combo := floor(coalesce((p->>'maxCombo')::numeric, 0));
  v_dur := floor(coalesce((p->>'durationSec')::numeric, 0));

  if v_score < 0 then return jsonb_build_object('accepted', false, 'error', '分数无效'); end if;
  if v_wave < 1 or v_wave > 999 then return jsonb_build_object('accepted', false, 'error', '波次超出合法范围'); end if;
  if v_tier < 1 or v_tier > 5 then return jsonb_build_object('accepted', false, 'error', '危机等级无效'); end if;
  if v_combo < 0 or v_combo > 50000 then return jsonb_build_object('accepted', false, 'error', '连击数异常'); end if;
  if v_dur < 0 or v_dur > 604800 then return jsonb_build_object('accepted', false, 'error', '对局时长无效'); end if;
  if v_core not in ('', 'thunder_core', 'phantom_core', 'fusion_core') then v_core := ''; end if;

  if v_mode = 'zen' then v_tier := 1; end if;
  v_tier := least(v_tier, greatest(1, prof.unlocked_tier));

  tier_factor := case when v_mode = 'roguelite' then (array[1, 1.3, 1.65, 2.1, 2.8])[v_tier] else 1 end;
  max_score := (6000 + v_wave * v_wave * 500 + v_wave * 4000) * 3.6 * tier_factor;
  min_dur := case when v_wave <= 1 then 0 else least(1800, greatest(1, floor((v_wave - 1) * 0.6)::int)) end;

  if v_dur < min_dur then return jsonb_build_object('accepted', false, 'error', '对局时长过短，未通过校验'); end if;
  if v_score > max_score then return jsonb_build_object('accepted', false, 'error', '得分超出合理阈值，未通过校验'); end if;
  if v_victory and v_mode = 'roguelite' and v_wave < 15 then
    return jsonb_build_object('accepted', false, 'error', '通关波次不足 15 波');
  end if;

  next_unlock := prof.unlocked_tier;
  if v_mode = 'roguelite' and v_victory then
    next_unlock := greatest(next_unlock, least(5, v_tier + 1));
    update public.profiles set unlocked_tier = next_unlock where id = uid;
  end if;

  select * into existing from public.leaderboard_scores where user_id = uid and mode = v_mode;
  if not found then
    insert into public.leaderboard_scores
      (user_id, mode, best_score, best_wave, crisis_tier, starter_core, top_perks, max_combo, victory)
    values (uid, v_mode, v_score, v_wave, v_tier, v_core, v_perks, v_combo, v_victory);
    new_pb := true; best_s := v_score; best_w := v_wave;
  elsif v_score > existing.best_score or (v_score = existing.best_score and v_wave > existing.best_wave) then
    update public.leaderboard_scores
       set best_score = v_score, best_wave = v_wave, crisis_tier = v_tier, starter_core = v_core,
           top_perks = v_perks, max_combo = v_combo, victory = (existing.victory or v_victory),
           updated_at = now()
     where user_id = uid and mode = v_mode;
    new_pb := v_score > existing.best_score; best_s := v_score; best_w := v_wave;
  else
    best_s := existing.best_score; best_w := existing.best_wave;
  end if;

  rank_info := public.nb_my_rank(uid, v_mode);
  return jsonb_build_object(
    'accepted', true, 'newPersonalBest', new_pb, 'bestScore', best_s, 'bestWave', best_w,
    'rank', rank_info->'rank', 'gapToAbove', rank_info->'gapToAbove', 'unlockedTier', next_unlock);
end $$;
revoke all on function public.nb_submit_score(jsonb) from public, anon;
grant execute on function public.nb_submit_score(jsonb) to authenticated;

-- Public leaderboard (works for anonymous visitors; adds "myEntry" when logged in).
create or replace function public.nb_get_leaderboard(p_mode text, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_mode text := case when p_mode = 'zen' then 'zen' else 'roguelite' end;
  v_limit int := greatest(1, least(50, coalesce(p_limit, 50)));
  entries jsonb;
  mine jsonb := null;
begin
  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.rank), '[]'::jsonb) into entries from (
    select row_number() over (order by s.best_score desc, s.best_wave desc, s.updated_at asc) as rank,
           s.user_id as "userId", u.username, s.best_score as "bestScore", s.best_wave as "bestWave",
           s.crisis_tier as "crisisTier", s.starter_core as "starterCore", s.top_perks as "topPerks",
           s.max_combo as "maxCombo", s.victory
      from public.leaderboard_scores s
      join public.profiles u on u.id = s.user_id
     where s.mode = v_mode
     order by s.best_score desc, s.best_wave desc, s.updated_at asc
     limit v_limit
  ) t;

  if uid is not null then
    mine := public.nb_my_rank(uid, v_mode);
    if mine is not null then
      mine := mine || jsonb_build_object('username', (select username from public.profiles where id = uid));
    end if;
  end if;

  return jsonb_build_object('mode', v_mode, 'entries', entries, 'myEntry', mine);
end $$;
grant execute on function public.nb_get_leaderboard(text, int) to anon, authenticated;
