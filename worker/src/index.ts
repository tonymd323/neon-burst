import {
  isValidPassword,
  normalizeUsername,
  validateScorePayload,
  type LeaderboardMode,
} from './validation';

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(colName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  ALLOWED_ORIGINS?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

// Daily ping so the free Supabase project never hits the 7-day inactivity pause.
async function pingSupabase(env: Env): Promise<{ ok: boolean; status: number }> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { ok: false, status: 0 };
  }
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/nb_get_leaderboard`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_mode: 'roguelite', p_limit: 1 }),
  });
  return { ok: res.ok, status: res.status };
}

interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  password_salt: string;
  unlocked_tier: number;
  created_at: number;
}

interface ScoreRow {
  user_id: string;
  username: string;
  mode: string;
  best_score: number;
  best_wave: number;
  crisis_tier: number;
  starter_core: string;
  top_perks: string;
  max_combo: number;
  victory: number;
  updated_at: number;
}

interface GuestSyncPayload {
  unlockedTier?: unknown;
  roguelite?: unknown;
  zen?: unknown;
}

const JWT_TTL_SEC = 90 * 24 * 3600;
const PBKDF2_ITERATIONS = 100_000;
const RATE_WINDOW_MS = 60_000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number): boolean {
  const now = Date.now();
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) {
      if (v.resetAt <= now) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function isAllowedOrigin(origin: string | null, env: Env): boolean {
  if (!origin) return true;
  if (origin === 'https://tonymd323.github.io') return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (/^http:\/\/192\.168\.\d+\.\d+(:\d+)?$/i.test(origin)) return true;
  if (env.ALLOWED_ORIGINS) {
    const extras = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
    if (extras.includes(origin)) return true;
  }
  return false;
}

function buildCorsHeaders(request: Request, env: Env): HeadersInit {
  const origin = request.headers.get('Origin');
  const allowOrigin = origin && isAllowedOrigin(origin, env) ? origin : 'https://tonymd323.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  request: Request,
  env: Env,
  data: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(request, env),
    },
  });
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

async function hashPassword(password: string, saltBytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return toBase64Url(new Uint8Array(bits));
}

async function signJwt(
  payload: { sub: string; username: string },
  secret: string,
): Promise<string> {
  const header = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const exp = Math.floor(Date.now() / 1000) + JWT_TTL_SEC;
  const body = toBase64Url(
    new TextEncoder().encode(JSON.stringify({ sub: payload.sub, username: payload.username, exp })),
  );
  const signingInput = `${header}.${body}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput)),
  );
  return `${signingInput}.${toBase64Url(sig)}`;
}

async function verifyJwt(
  token: string,
  secret: string,
): Promise<{ sub: string; username: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, bodyB64, sigB64] = parts as [string, string, string];
  const signingInput = `${headerB64}.${bodyB64}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    sigBytes = fromBase64Url(sigB64);
  } catch {
    return null;
  }
  const ok = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    new TextEncoder().encode(signingInput),
  );
  if (!ok) return null;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(bodyB64))) as {
      sub?: string;
      username?: string;
      exp?: number;
    };
    if (!parsed.sub || !parsed.username || !parsed.exp) return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { sub: parsed.sub, username: parsed.username };
  } catch {
    return null;
  }
}

async function getAuthUser(request: Request, env: Env): Promise<UserRow | null> {
  const auth = request.headers.get('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token || !env.JWT_SECRET) return null;
  const claims = await verifyJwt(token, env.JWT_SECRET);
  if (!claims) return null;
  const user = await env.DB.prepare(
    'SELECT id, username, password_hash, password_salt, unlocked_tier, created_at FROM users WHERE id = ?',
  )
    .bind(claims.sub)
    .first<UserRow>();
  return user ?? null;
}

async function upsertUserBestScore(
  env: Env,
  userId: string,
  mode: LeaderboardMode,
  score: number,
  wave: number,
  crisisTier: number,
  starterCore: string,
  topPerks: string,
  maxCombo: number,
  victory: boolean,
): Promise<{ newPersonalBest: boolean; bestScore: number; bestWave: number }> {
  const existing = await env.DB.prepare(
    'SELECT best_score, best_wave FROM leaderboard_scores WHERE user_id = ? AND mode = ?',
  )
    .bind(userId, mode)
    .first<{ best_score: number; best_wave: number }>();

  const now = Math.floor(Date.now() / 1000);
  if (!existing) {
    await env.DB.prepare(
      `INSERT INTO leaderboard_scores
       (user_id, mode, best_score, best_wave, crisis_tier, starter_core, top_perks, max_combo, victory, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        userId,
        mode,
        score,
        wave,
        crisisTier,
        starterCore,
        topPerks,
        maxCombo,
        victory ? 1 : 0,
        now,
      )
      .run();
    return { newPersonalBest: true, bestScore: score, bestWave: wave };
  }

  const isHigherScore = score > existing.best_score;
  const isSameScoreBetterWave = score === existing.best_score && wave > existing.best_wave;

  if (isHigherScore || isSameScoreBetterWave) {
    await env.DB.prepare(
      `UPDATE leaderboard_scores
       SET best_score = ?, best_wave = ?, crisis_tier = ?, starter_core = ?, top_perks = ?,
           max_combo = ?, victory = MAX(victory, ?), updated_at = ?
       WHERE user_id = ? AND mode = ?`,
    )
      .bind(
        score,
        wave,
        crisisTier,
        starterCore,
        topPerks,
        maxCombo,
        victory ? 1 : 0,
        now,
        userId,
        mode,
      )
      .run();
    return { newPersonalBest: isHigherScore, bestScore: score, bestWave: wave };
  }

  return {
    newPersonalBest: false,
    bestScore: existing.best_score,
    bestWave: existing.best_wave,
  };
}

async function applyGuestSync(
  env: Env,
  user: UserRow,
  guestSync: unknown,
): Promise<number> {
  if (!guestSync || typeof guestSync !== 'object') {
    return user.unlocked_tier;
  }
  const sync = guestSync as GuestSyncPayload;
  let nextTier = user.unlocked_tier;

  if (typeof sync.unlockedTier === 'number' && Number.isFinite(sync.unlockedTier)) {
    const candidateTier = Math.max(1, Math.min(5, Math.floor(sync.unlockedTier)));
    if (candidateTier > nextTier) {
      nextTier = candidateTier;
      await env.DB.prepare('UPDATE users SET unlocked_tier = ? WHERE id = ?')
        .bind(nextTier, user.id)
        .run();
    }
  }

  for (const mode of ['roguelite', 'zen'] as const) {
    const rawEntry = sync[mode];
    if (!rawEntry || typeof rawEntry !== 'object') continue;
    const validated = validateScorePayload({ ...(rawEntry as Record<string, unknown>), mode });
    if (!validated.ok || validated.data.score <= 0) continue;
    const d = validated.data;
    await upsertUserBestScore(
      env,
      user.id,
      mode,
      d.score,
      d.wave,
      d.crisisTier,
      d.starterCore,
      d.topPerks,
      d.maxCombo,
      d.victory,
    );
  }

  return nextTier;
}

async function getUserBestScores(
  env: Env,
  userId: string,
): Promise<{ roguelite: number; zen: number }> {
  const rows = await env.DB.prepare(
    'SELECT mode, best_score FROM leaderboard_scores WHERE user_id = ?',
  )
    .bind(userId)
    .all<{ mode: string; best_score: number }>();

  let roguelite = 0;
  let zen = 0;
  for (const row of rows.results ?? []) {
    if (row.mode === 'roguelite') roguelite = Math.max(roguelite, row.best_score);
    if (row.mode === 'zen') zen = Math.max(zen, row.best_score);
  }
  return { roguelite, zen };
}

async function getRankForUser(
  env: Env,
  userId: string,
  mode: LeaderboardMode,
): Promise<{
  rank: number;
  bestScore: number;
  bestWave: number;
  crisisTier: number;
  starterCore: string;
  topPerks: string;
  gapToAbove: number | null;
} | null> {
  const mine = await env.DB.prepare(
    `SELECT best_score, best_wave, crisis_tier, starter_core, top_perks, updated_at
     FROM leaderboard_scores WHERE user_id = ? AND mode = ?`,
  )
    .bind(userId, mode)
    .first<{
      best_score: number;
      best_wave: number;
      crisis_tier: number;
      starter_core: string;
      top_perks: string;
      updated_at: number;
    }>();

  if (!mine) return null;

  const ahead = await env.DB.prepare(
    `SELECT COUNT(*) AS cnt FROM leaderboard_scores
     WHERE mode = ? AND (
       best_score > ?
       OR (best_score = ? AND best_wave > ?)
       OR (best_score = ? AND best_wave = ? AND updated_at < ?)
     )`,
  )
    .bind(
      mode,
      mine.best_score,
      mine.best_score,
      mine.best_wave,
      mine.best_score,
      mine.best_wave,
      mine.updated_at,
    )
    .first<{ cnt: number }>();

  const rank = (ahead?.cnt ?? 0) + 1;
  let gapToAbove: number | null = null;
  if (rank > 1) {
    const above = await env.DB.prepare(
      `SELECT best_score FROM leaderboard_scores
       WHERE mode = ? AND (
         best_score > ?
         OR (best_score = ? AND best_wave > ?)
         OR (best_score = ? AND best_wave = ? AND updated_at < ?)
       )
       ORDER BY best_score ASC, best_wave ASC, updated_at DESC
       LIMIT 1`,
    )
      .bind(
        mode,
        mine.best_score,
        mine.best_score,
        mine.best_wave,
        mine.best_score,
        mine.best_wave,
        mine.updated_at,
      )
      .first<{ best_score: number }>();
    if (above) {
      gapToAbove = Math.max(0, above.best_score - mine.best_score);
    }
  }

  return {
    rank,
    bestScore: mine.best_score,
    bestWave: mine.best_wave,
    crisisTier: mine.crisis_tier,
    starterCore: mine.starter_core,
    topPerks: mine.top_perks,
    gapToAbove,
  };
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await pingSupabase(env);
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
    }

    const url = new URL(request.url);
    const path = url.pathname;
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';

    try {
      if (request.method === 'GET' && path === '/api/keepalive') {
        return jsonResponse(request, env, await pingSupabase(env));
      }

      if (request.method === 'GET' && path === '/api/health') {
        return jsonResponse(request, env, { ok: true, service: 'neon-burst-api' });
      }

      if (request.method === 'POST' && path === '/api/auth/register') {
        if (!checkRateLimit(`auth:${ip}`, 15)) {
          return jsonResponse(request, env, { error: '操作过于频繁，请稍后再试' }, 429);
        }
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        const username = normalizeUsername(body?.username);
        if (!username) {
          return jsonResponse(
            request,
            env,
            { error: '昵称需为 2~16 位中英文、数字或下划线' },
            400,
          );
        }
        const rawPassword = body?.password;
        if (!isValidPassword(rawPassword)) {
          return jsonResponse(request, env, { error: '密码需为 4~64 位字符' }, 400);
        }

        const existing = await env.DB.prepare('SELECT id FROM users WHERE username = ?')
          .bind(username)
          .first<{ id: string }>();
        if (existing) {
          return jsonResponse(request, env, { error: '该昵称已被占用，请更换或直接登录' }, 409);
        }

        const userId = crypto.randomUUID();
        const saltBytes = crypto.getRandomValues(new Uint8Array(16));
        const saltB64 = toBase64Url(saltBytes);
        const hashB64 = await hashPassword(rawPassword, saltBytes);
        const createdAt = Math.floor(Date.now() / 1000);

        await env.DB.prepare(
          'INSERT INTO users (id, username, password_hash, password_salt, unlocked_tier, created_at) VALUES (?, ?, ?, ?, 1, ?)',
        )
          .bind(userId, username, hashB64, saltB64, createdAt)
          .run();

        const userRow: UserRow = {
          id: userId,
          username,
          password_hash: hashB64,
          password_salt: saltB64,
          unlocked_tier: 1,
          created_at: createdAt,
        };
        const unlockedTier = await applyGuestSync(env, userRow, body?.guestSync);
        const bestScores = await getUserBestScores(env, userId);
        const token = await signJwt({ sub: userId, username }, env.JWT_SECRET);

        return jsonResponse(
          request,
          env,
          {
            token,
            user: { id: userId, username, unlockedTier, bestScores },
          },
          201,
        );
      }

      if (request.method === 'POST' && path === '/api/auth/login') {
        if (!checkRateLimit(`auth:${ip}`, 15)) {
          return jsonResponse(request, env, { error: '尝试次数过多，请稍后再试' }, 429);
        }
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        const username = normalizeUsername(body?.username);
        const rawPassword = body?.password;
        if (!username || !isValidPassword(rawPassword)) {
          return jsonResponse(request, env, { error: '请输入有效的昵称与密码' }, 400);
        }

        const user = await env.DB.prepare(
          'SELECT id, username, password_hash, password_salt, unlocked_tier, created_at FROM users WHERE username = ?',
        )
          .bind(username)
          .first<UserRow>();

        if (!user) {
          return jsonResponse(request, env, { error: '昵称或密码错误' }, 401);
        }

        const computedHash = await hashPassword(
          rawPassword,
          fromBase64Url(user.password_salt),
        );
        const ok = timingSafeEqual(
          fromBase64Url(computedHash),
          fromBase64Url(user.password_hash),
        );
        if (!ok) {
          return jsonResponse(request, env, { error: '昵称或密码错误' }, 401);
        }

        const unlockedTier = await applyGuestSync(env, user, body?.guestSync);
        const bestScores = await getUserBestScores(env, user.id);
        const token = await signJwt({ sub: user.id, username: user.username }, env.JWT_SECRET);

        return jsonResponse(request, env, {
          token,
          user: { id: user.id, username: user.username, unlockedTier, bestScores },
        });
      }

      if (request.method === 'GET' && path === '/api/auth/me') {
        const user = await getAuthUser(request, env);
        if (!user) {
          return jsonResponse(request, env, { error: '未登录或会话已过期' }, 401);
        }
        const bestScores = await getUserBestScores(env, user.id);
        return jsonResponse(request, env, {
          user: {
            id: user.id,
            username: user.username,
            unlockedTier: user.unlocked_tier,
            bestScores,
          },
        });
      }

      if (request.method === 'POST' && path === '/api/scores') {
        if (!checkRateLimit(`score:${ip}`, 30)) {
          return jsonResponse(request, env, { error: '提交过于频繁，请稍后再试' }, 429);
        }
        const user = await getAuthUser(request, env);
        if (!user) {
          return jsonResponse(request, env, { error: '请先登录后上传战绩' }, 401);
        }

        const rawBody = await request.json().catch(() => null);
        const check = validateScorePayload(rawBody);
        if (!check.ok) {
          return jsonResponse(request, env, { error: check.error }, 400);
        }

        const data = check.data;
        const clampedTier =
          data.mode === 'roguelite'
            ? Math.min(data.crisisTier, Math.max(1, user.unlocked_tier))
            : 1;

        let nextUnlockedTier = user.unlocked_tier;
        if (data.mode === 'roguelite' && data.victory) {
          const candidateTier = Math.min(5, clampedTier + 1);
          if (candidateTier > nextUnlockedTier) {
            nextUnlockedTier = candidateTier;
            await env.DB.prepare('UPDATE users SET unlocked_tier = ? WHERE id = ?')
              .bind(nextUnlockedTier, user.id)
              .run();
          }
        }

        const upsert = await upsertUserBestScore(
          env,
          user.id,
          data.mode,
          data.score,
          data.wave,
          clampedTier,
          data.starterCore,
          data.topPerks,
          data.maxCombo,
          data.victory,
        );

        const rankInfo = await getRankForUser(env, user.id, data.mode);

        return jsonResponse(request, env, {
          accepted: true,
          newPersonalBest: upsert.newPersonalBest,
          bestScore: upsert.bestScore,
          bestWave: upsert.bestWave,
          rank: rankInfo?.rank ?? null,
          gapToAbove: rankInfo?.gapToAbove ?? null,
          unlockedTier: nextUnlockedTier,
        });
      }

      if (request.method === 'GET' && path === '/api/leaderboard') {
        const modeParam = url.searchParams.get('mode');
        const mode: LeaderboardMode = modeParam === 'zen' ? 'zen' : 'roguelite';
        const limitRaw = Number.parseInt(url.searchParams.get('limit') ?? '50', 10);
        const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, limitRaw)) : 50;

        const rows = await env.DB.prepare(
          `SELECT s.user_id, u.username, s.mode, s.best_score, s.best_wave, s.crisis_tier,
                  s.starter_core, s.top_perks, s.max_combo, s.victory, s.updated_at
           FROM leaderboard_scores s
           JOIN users u ON u.id = s.user_id
           WHERE s.mode = ?
           ORDER BY s.best_score DESC, s.best_wave DESC, s.updated_at ASC
           LIMIT ?`,
        )
          .bind(mode, limit)
          .all<ScoreRow>();

        const entries = (rows.results ?? []).map((row, index) => ({
          rank: index + 1,
          userId: row.user_id,
          username: row.username,
          bestScore: row.best_score,
          bestWave: row.best_wave,
          crisisTier: row.crisis_tier,
          starterCore: row.starter_core,
          topPerks: row.top_perks,
          maxCombo: row.max_combo,
          victory: Boolean(row.victory),
          updatedAt: row.updated_at,
        }));

        const authUser = await getAuthUser(request, env);
        const myRank = authUser ? await getRankForUser(env, authUser.id, mode) : null;

        return jsonResponse(request, env, {
          mode,
          entries,
          myEntry: authUser && myRank
            ? {
                username: authUser.username,
                ...myRank,
              }
            : null,
        });
      }

      return jsonResponse(request, env, { error: 'Not Found' }, 404);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal Error';
      return jsonResponse(request, env, { error: msg }, 500);
    }
  },
};
