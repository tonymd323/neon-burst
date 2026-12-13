-- Neon Burst: Supabase schema (accounts, weekly seasons S0/S1/..., read-only historical leaderboards, anti-cheat RPCs)
-- Run this whole file once in Supabase Dashboard -> SQL Editor for a fresh project.
-- For an existing project migrating existing records into S0 read-only archive, run supabase/migrate_seasons.sql instead.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null,
  unlocked_tier int not null default 1 check (unlocked_tier between 1 and 5),
  unlocked_tier_season text not null default 's0',
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create table if not exists public.leaderboard_scores (
  season_id text not null default 's0',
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
  primary key (season_id, user_id, mode)
);
create index if not exists leaderboard_season_mode_score_idx
  on public.leaderboard_scores (season_id, mode, best_score desc, best_wave desc, updated_at asc);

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

-- Deterministic weekly season clock (Asia/Shanghai UTC+8: S1 starts 2026-12-13 00:00+08, Sun 00:00 -> Sat 23:00).
create or replace function public.nb_season_state()
returns table (
  season_num int,
  season_id text,
  is_settling boolean,
  writable_season_id text,
  starts_at timestamptz,
  ends_at timestamptz,
  next_starts_at timestamptz
) language plpgsql stable security definer set search_path = public as $$
declare
  s1_anchor timestamptz := timestamptz '2026-12-13 00:00:00+08';
  elapsed_sec double precision;
  w_idx int;
  s_num int;
  off_sec double precision;
  settling boolean;
  s_start timestamptz;
begin
  if now() < s1_anchor then
    return query select
      0,
      's0'::text,
      true,
      null::text,
      s1_anchor - interval '7 days',
      s1_anchor - interval '1 hour',
      s1_anchor;
    return;
  end if;

  elapsed_sec := extract(epoch from (now() - s1_anchor));
  w_idx := floor(elapsed_sec / 604800)::int;
  s_num := w_idx + 1;
  off_sec := elapsed_sec - (w_idx::double precision * 604800);
  settling := off_sec >= 601200;
  s_start := s1_anchor + make_interval(days => w_idx * 7);

  return query select
    s_num,
    's' || s_num::text,
    settling,
    case when settling then null else 's' || s_num::text end,
    s_start,
    s_start + interval '6 days 23 hours',
    s_start + interval '7 days';
end $$;
revoke all on function public.nb_season_state() from public, anon, authenticated;

drop function if exists public.nb_my_rank(uuid, text);
drop function if exists public.nb_get_leaderboard(text, int);

-- Internal helper: rank info for one user in one mode & season.
create or replace function public.nb_my_rank(p_user uuid, p_mode text, p_season_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  mine public.leaderboard_scores%rowtype;
  ahead int;
  above bigint;
begin
  select * into mine
    from public.leaderboard_scores
   where season_id = p_season_id and user_id = p_user and mode = p_mode;
  if not found then return null; end if;

  select count(*) into ahead from public.leaderboard_scores s
   where s.season_id = p_season_id and s.mode = p_mode and (
     s.best_score > mine.best_score
     or (s.best_score = mine.best_score and s.best_wave > mine.best_wave)
     or (s.best_score = mine.best_score and s.best_wave = mine.best_wave and s.updated_at < mine.updated_at));

  select s.best_score into above from public.leaderboard_scores s
   where s.season_id = p_season_id and s.mode = p_mode and (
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
revoke all on function public.nb_my_rank(uuid, text, text) from public, anon, authenticated;

-- Profile + current season best scores; auto-resets Crisis Tier to I at the start of each new season.
create or replace function public.nb_sync_profile(p_guest_tier int default 1)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  st record;
  eff_tier int := 1;
  rb bigint := 0;
  zb bigint := 0;
begin
  if uid is null then return jsonb_build_object('error', '未登录'); end if;
  select * into prof from public.profiles where id = uid;
  if not found then return jsonb_build_object('error', '账号资料缺失'); end if;

  select * into st from public.nb_season_state();

  if st.writable_season_id is not null then
    if prof.unlocked_tier_season <> st.writable_season_id then
      update public.profiles
         set unlocked_tier = least(5, greatest(1, coalesce(p_guest_tier, 1))),
             unlocked_tier_season = st.writable_season_id
       where id = uid returning * into prof;
    else
      update public.profiles
         set unlocked_tier = greatest(unlocked_tier, least(5, greatest(1, coalesce(p_guest_tier, 1))))
       where id = uid returning * into prof;
    end if;
    eff_tier := prof.unlocked_tier;
    select coalesce(max(best_score), 0) into rb
      from public.leaderboard_scores
     where season_id = st.writable_season_id and user_id = uid and mode = 'roguelite';
    select coalesce(max(best_score), 0) into zb
      from public.leaderboard_scores
     where season_id = st.writable_season_id and user_id = uid and mode = 'zen';
  else
    eff_tier := 1;
    rb := 0;
    zb := 0;
  end if;

  return jsonb_build_object(
    'id', prof.id,
    'username', prof.username,
    'unlockedTier', eff_tier,
    'bestScores', jsonb_build_object('roguelite', rb, 'zen', zb),
    'seasonId', coalesce(st.writable_season_id, 's' || (st.season_num + 1)::text)
  );
end $$;
revoke all on function public.nb_sync_profile(int) from public, anon;
grant execute on function public.nb_sync_profile(int) to authenticated;

-- Score submission: writes ONLY to the active weekly season; rejects during settlement (Sat 23:00 - Sun 00:00) & S0.
create or replace function public.nb_submit_score(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  st record;
  v_season text;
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
  stage_factor numeric;
  max_score numeric;
  min_dur int;
  existing public.leaderboard_scores%rowtype;
  new_pb boolean := false;
  next_unlock int;
  best_s bigint; best_w int;
  rank_info jsonb;
begin
  if uid is null then return jsonb_build_object('accepted', false, 'error', '请先登录后上传战绩'); end if;
  select * into prof from public.profiles where id = uid for update;
  if not found then return jsonb_build_object('accepted', false, 'error', '账号资料缺失'); end if;

  select * into st from public.nb_season_state();
  if st.is_settling or st.writable_season_id is null then
    return jsonb_build_object(
      'accepted', false,
      'error', format('当前为休赛结算期，S%s 赛季将于周日 00:00 正式开启（S%s 榜单已封榜只读）', st.season_num + 1, st.season_num)
    );
  end if;
  v_season := st.writable_season_id;

  if prof.unlocked_tier_season <> v_season then
    update public.profiles
       set unlocked_tier = 1, unlocked_tier_season = v_season
     where id = uid returning * into prof;
  end if;

  if v_mode is null or v_mode not in ('roguelite', 'zen') then
    return jsonb_build_object('accepted', false, 'error', '无效的游戏模式');
  end if;
  if coalesce(jsonb_typeof(p->'score'), '') <> 'number' or
     (p->>'score')::numeric not between 0 and 9007199254740991 or
     trunc((p->>'score')::numeric) <> (p->>'score')::numeric then
    return jsonb_build_object('accepted', false, 'error', '分数无效');
  end if;
  if p->>'seasonId' is not null and p->>'seasonId' <> v_season then
    return jsonb_build_object('accepted', false, 'error', '该局所属赛季已结束');
  end if;
  v_score := (p->>'score')::bigint;
  v_wave := floor(coalesce((p->>'wave')::numeric, 0));
  v_tier := floor(coalesce((p->>'crisisTier')::numeric, 1));
  v_combo := floor(coalesce((p->>'maxCombo')::numeric, 0));
  v_dur := floor(coalesce((p->>'durationSec')::numeric, 0));

  if v_score < 0 then return jsonb_build_object('accepted', false, 'error', '分数无效'); end if;
  if v_wave < 1 or v_wave > 999 then return jsonb_build_object('accepted', false, 'error', '波次超出合法范围'); end if;
  if v_tier < 1 or v_tier > 5 then return jsonb_build_object('accepted', false, 'error', '危机等级无效'); end if;
  if v_combo < 0 or v_combo > greatest(50000, least(5000000, v_wave * 10000)) then return jsonb_build_object('accepted', false, 'error', '连击数异常'); end if;
  if v_dur < 0 or v_dur > 604800 then return jsonb_build_object('accepted', false, 'error', '对局时长无效'); end if;
  if v_core not in ('', 'thunder_core', 'phantom_core', 'fusion_core') then v_core := ''; end if;

  if v_mode = 'zen' then v_tier := 1; end if;
  v_tier := least(v_tier, greatest(1, prof.unlocked_tier));

  -- Mirror getStageInfo and both the HP and score multipliers of CRISIS_TIERS.
  -- In endless mode enemy health grows 13% per wave. Zen keeps linear HP growth.
  tier_factor := case when v_mode = 'roguelite' then
    (array[1, 1.3, 1.65, 2.1, 2.8])[v_tier] * (array[1, 1.2, 1.45, 1.75, 2.15])[v_tier] else 1 end;
  stage_factor := case
    when v_mode = 'zen' then 1
    when v_wave <= 5 then 1 + (v_wave - 1) * 0.09
    when v_wave <= 10 then 1.55 + (v_wave - 6) * 0.14
    when v_wave <= 15 then 2.35 + (v_wave - 11) * 0.18
    else 3.45 * power(1.13::numeric, least(160, v_wave - 16)) end;
  max_score := least(9007199254740991, round((6000 + v_wave * v_wave * 500 + v_wave * 4000)
                * 3.6 * tier_factor * stage_factor));
  min_dur := case when v_wave <= 1 then 0 else least(1800, greatest(1, floor((v_wave - 1) * 0.6)::int)) end;

  if v_dur < min_dur then return jsonb_build_object('accepted', false, 'error', '对局时长过短，未通过校验'); end if;
  if v_score > max_score then return jsonb_build_object('accepted', false, 'error', '得分超出合理阈值，未通过校验'); end if;
  if v_victory and v_mode = 'roguelite' and v_wave < 15 then
    return jsonb_build_object('accepted', false, 'error', '通关波次不足 15 波');
  end if;

  next_unlock := prof.unlocked_tier;
  if v_mode = 'roguelite' and v_victory then
    next_unlock := greatest(next_unlock, least(5, v_tier + 1));
    update public.profiles
       set unlocked_tier = next_unlock, unlocked_tier_season = v_season
     where id = uid;
  end if;

  select * into existing
    from public.leaderboard_scores
   where season_id = v_season and user_id = uid and mode = v_mode;

  if not found then
    insert into public.leaderboard_scores
      (season_id, user_id, mode, best_score, best_wave, crisis_tier, starter_core, top_perks, max_combo, victory)
    values (v_season, uid, v_mode, v_score, v_wave, v_tier, v_core, v_perks, v_combo, v_victory);
    new_pb := true; best_s := v_score; best_w := v_wave;
  elsif v_score > existing.best_score or (v_score = existing.best_score and v_wave > existing.best_wave) then
    update public.leaderboard_scores
       set best_score = v_score, best_wave = v_wave, crisis_tier = v_tier, starter_core = v_core,
           top_perks = v_perks, max_combo = v_combo, victory = (existing.victory or v_victory),
           updated_at = now()
     where season_id = v_season and user_id = uid and mode = v_mode;
    new_pb := v_score > existing.best_score; best_s := v_score; best_w := v_wave;
  else
    best_s := existing.best_score; best_w := existing.best_wave;
  end if;

  rank_info := public.nb_my_rank(uid, v_mode, v_season);
  return jsonb_build_object(
    'accepted', true,
    'seasonId', v_season,
    'newPersonalBest', new_pb,
    'bestScore', best_s,
    'bestWave', best_w,
    'rank', rank_info->'rank',
    'gapToAbove', rank_info->'gapToAbove',
    'unlockedTier', next_unlock
  );
end $$;
revoke all on function public.nb_submit_score(jsonb) from public, anon;
grant execute on function public.nb_submit_score(jsonb) to authenticated;

-- One private, versioned inventory per player. Seasons only scope the journey and tier.
create table if not exists public.nb_player_saves (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  revision bigint not null default 0,
  state jsonb,
  updated_at timestamptz not null default now()
);
alter table public.nb_player_saves enable row level security;
revoke all on table public.nb_player_saves from public, anon, authenticated;

-- Null state reads. A write needs the revision the client actually read.
create or replace function public.nb_sync_progress(
  p_revision bigint default null, p_state jsonb default null,
  p_season text default null, p_tier int default 1
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  player public.profiles%rowtype;
  saved public.nb_player_saves%rowtype;
  active_season text;
  accepted boolean := false;
begin
  if uid is null then raise exception '请先登录'; end if;
  select writable_season_id into active_season from public.nb_season_state();
  select * into player from public.profiles where id = uid for update;
  if not found then raise exception '账号资料缺失'; end if;
  if p_state is not null then
    if p_revision is null or p_revision < 0 or octet_length(p_state::text) > 16384
       or jsonb_typeof(p_state) is distinct from 'object'
       or jsonb_typeof(p_state->'heroLevels') is distinct from 'object'
       or jsonb_typeof(p_state->'equipLevels') is distinct from 'object'
       or jsonb_typeof(p_state->'paragon') is distinct from 'object'
       or jsonb_typeof(p_state->'inkCoins') is distinct from 'number'
       or jsonb_typeof(p_state->'drinkInventory') is distinct from 'object'
       or jsonb_typeof(p_state->'journey') is distinct from 'object' then
      raise exception '无效的存档';
    end if;
    if active_season is not null and ((p_state->'journey'->>'seasonId') is distinct from active_season
         or p_season is distinct from active_season) then raise exception '赛季已变更，请刷新'; end if;
    insert into public.nb_player_saves (user_id) values (uid) on conflict do nothing;
    update public.nb_player_saves
       set state = p_state, revision = revision + 1, updated_at = now()
     where user_id = uid and revision = p_revision;
    accepted := found;
  end if;
  if active_season is not null and p_season = active_season then
    update public.profiles
       set unlocked_tier = greatest(case when unlocked_tier_season = active_season then unlocked_tier else 1 end,
                                    least(5, greatest(1, p_tier))), unlocked_tier_season = active_season
     where id = uid and (unlocked_tier_season <> active_season or unlocked_tier < p_tier)
     returning * into player;
    if not found then select * into player from public.profiles where id = uid; end if;
  end if;
  select * into saved from public.nb_player_saves where user_id = uid;
  return jsonb_build_object(
    'accountId', uid, 'revision', coalesce(saved.revision, 0), 'state', saved.state,
    'saved', accepted, 'seasonId', active_season,
    'unlockedTier', case when player.unlocked_tier_season = active_season then player.unlocked_tier else 1 end
  );
end $$;
revoke all on function public.nb_sync_progress(bigint, jsonb, text, int) from public, anon;
grant execute on function public.nb_sync_progress(bigint, jsonb, text, int) to authenticated;

-- Public leaderboard: supports active season AND any historical read-only season (S0, S1, ...).
create or replace function public.nb_get_leaderboard(
  p_mode text,
  p_limit int default 50,
  p_season_id text default null
)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  st record;
  v_mode text := case when p_mode = 'zen' then 'zen' else 'roguelite' end;
  v_limit int := greatest(1, least(50, coalesce(p_limit, 50)));
  v_req_num int;
  v_season_num int;
  v_season text;
  v_readonly boolean;
  v_s1_anchor timestamptz := timestamptz '2026-12-13 00:00:00+08';
  v_starts timestamptz;
  v_ends timestamptz;
  entries jsonb;
  seasons jsonb;
  mine jsonb := null;
begin
  select * into st from public.nb_season_state();

  if p_season_id is not null and p_season_id ~ '^s(0|[1-9][0-9]*)$' then
    v_req_num := substring(p_season_id from 2)::int;
    v_season_num := greatest(0, least(st.season_num, v_req_num));
  else
    v_season_num := st.season_num;
  end if;

  v_season := 's' || v_season_num::text;
  v_readonly := (st.writable_season_id is null) or (v_season <> st.writable_season_id);
  v_starts := v_s1_anchor + make_interval(days => (v_season_num - 1) * 7);
  v_ends := v_starts + interval '6 days 23 hours';

  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.rank), '[]'::jsonb) into entries from (
    select row_number() over (order by s.best_score desc, s.best_wave desc, s.updated_at asc) as rank,
           s.user_id as "userId", u.username, s.best_score as "bestScore", s.best_wave as "bestWave",
           s.crisis_tier as "crisisTier", s.starter_core as "starterCore", s.top_perks as "topPerks",
           s.max_combo as "maxCombo", s.victory
      from public.leaderboard_scores s
      join public.profiles u on u.id = s.user_id
     where s.season_id = v_season and s.mode = v_mode
     order by s.best_score desc, s.best_wave desc, s.updated_at asc
     limit v_limit
  ) t;

  if uid is not null then
    mine := public.nb_my_rank(uid, v_mode, v_season);
    if mine is not null then
      mine := mine || jsonb_build_object('username', (select username from public.profiles where id = uid));
    end if;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'seasonId', 's' || gs::text,
      'seasonNumber', gs,
      'isCurrent', (gs = st.season_num and not st.is_settling),
      'isReadOnly', (st.writable_season_id is null or ('s' || gs::text) <> st.writable_season_id),
      'startsAt', v_s1_anchor + make_interval(days => (gs - 1) * 7),
      'endsAt', v_s1_anchor + make_interval(days => (gs - 1) * 7) + interval '6 days 23 hours'
    ) order by gs desc
  ), '[]'::jsonb) into seasons
  from generate_series(0, st.season_num) as gs;

  return jsonb_build_object(
    'mode', v_mode,
    'seasonId', v_season,
    'seasonNumber', v_season_num,
    'isReadOnly', v_readonly,
    'isSettling', st.is_settling,
    'currentSeasonId', st.season_id,
    'currentSeasonNumber', st.season_num,
    'startsAt', v_starts,
    'endsAt', v_ends,
    'nextStartsAt', st.next_starts_at,
    'availableSeasons', seasons,
    'entries', entries,
    'myEntry', mine
  );
end $$;
grant execute on function public.nb_get_leaderboard(text, int, text) to anon, authenticated;
