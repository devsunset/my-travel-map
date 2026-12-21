// Cloudflare Pages Functions — /api/* 전체 라우터
// backend/main.py(FastAPI)의 모든 엔드포인트를 요청/응답 스펙·상태 코드·에러 메시지까지 동일하게 이식.
// 데이터 저장소: Cloudflare D1 (env.DB 바인딩, wrangler.toml 참고)
import { HttpError, json, errorResponse, readJsonBody, pathError } from './_lib/http.js';
import * as V from './_lib/validate.js';
import {
  currentUser, issueSession, passwordHash, verifyPassword, tokenUrlSafe, tokenHex, nowSeconds,
  loginLockRemaining, recordLoginFailure, clearLoginFailures,
} from './_lib/auth.js';
import { geocodeAddress, reverseGeocode } from './_lib/places.js';

export async function onRequest(context) {
  try {
    return await routeRequest(context.request, context.env);
  } catch (error) {
    return errorResponse(error);
  }
}

function methodNotAllowed(methods) {
  return new HttpError(405, 'Method Not Allowed', { Allow: methods.join(', ') });
}

function notFound() {
  return new HttpError(404, 'Not Found');
}

async function routeRequest(request, env) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  let pathname = url.pathname;
  if (!pathname.startsWith('/api')) throw notFound();
  pathname = pathname.slice(4).replace(/\/+$/, ''); // '/health', '/memories/12', '' …
  const segments = pathname.split('/').filter(Boolean);
  const [head, second] = segments;

  if (segments.length === 2 && head === 'qa' && second === 'status') {
    if (method !== 'GET') throw methodNotAllowed(['GET']);
    return qaStatus(env);
  }
  if (segments.length === 1) {
    switch (head) {
      case 'health':
        if (method !== 'GET') throw methodNotAllowed(['GET']);
        return json({ ok: true });
      case 'settings':
        if (method === 'GET') return getSettings(request, env);
        if (method === 'PUT') return putSettings(request, env);
        throw methodNotAllowed(['GET', 'PUT']);
      case 'memories':
        if (method === 'GET') return listMemories(request, env);
        if (method === 'POST') return createMemory(request, env);
        throw methodNotAllowed(['GET', 'POST']);
      case 'favorites':
        if (method === 'GET') return listFavorites(request, env);
        if (method === 'POST') return createFavorite(request, env);
        throw methodNotAllowed(['GET', 'POST']);
      case 'trips':
        if (method === 'GET') return listTrips(request, env);
        if (method === 'POST') return createTrip(request, env);
        throw methodNotAllowed(['GET', 'POST']);
      default:
        throw notFound();
    }
  }
  if (segments.length === 2) {
    if (head === 'auth') {
      switch (second) {
        case 'email-available':
          if (method !== 'GET') throw methodNotAllowed(['GET']);
          return emailAvailable(url, env);
        case 'signup':
          if (method !== 'POST') throw methodNotAllowed(['POST']);
          return signup(request, env);
        case 'login':
          if (method !== 'POST') throw methodNotAllowed(['POST']);
          return login(request, env);
        case 'me':
          if (method !== 'GET') throw methodNotAllowed(['GET']);
          return me(request, env);
        case 'logout':
          if (method !== 'POST') throw methodNotAllowed(['POST']);
          return logout(request, env);
        default:
          throw notFound();
      }
    }
    if (head === 'places') {
      if (second === 'address') {
        if (method !== 'GET') throw methodNotAllowed(['GET']);
        return addressSearch(url);
      }
      if (second === 'reverse') {
        if (method !== 'GET') throw methodNotAllowed(['GET']);
        return reverseAddress(url);
      }
      throw notFound();
    }
    if (head === 'memories') {
      if (method === 'PUT') return updateMemory(request, env, second);
      if (method === 'DELETE') return deleteMemory(request, env, second);
      throw methodNotAllowed(['PUT', 'DELETE']);
    }
    if (head === 'favorites') {
      if (method === 'DELETE') return deleteFavorite(request, env, second);
      throw methodNotAllowed(['DELETE']);
    }
    if (head === 'trips') {
      if (method === 'GET') return getTrip(request, env, second);
      if (method === 'PUT') return updateTrip(request, env, second);
      if (method === 'DELETE') return deleteTrip(request, env, second);
      throw methodNotAllowed(['GET', 'PUT', 'DELETE']);
    }
  }
  throw notFound();
}

// ---------------------------------------------------------------------------
// Health / QA
// ---------------------------------------------------------------------------

async function qaStatus(env) {
  const tables = new Set(
    (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map((row) => row.name),
  );
  // D1 은 PRAGMA journal_mode 조회를 SQLITE_AUTH 로 막으므로(WAL 저널을 D1 이 직접 관리),
  // 로컬 백엔드와 같은 응답 모양을 유지한다.
  let journalMode = 'wal';
  try {
    const row = await env.DB.prepare('PRAGMA journal_mode').first();
    if (row) journalMode = Object.values(row)[0];
  } catch {
    journalMode = 'wal';
  }
  const required = ['users', 'auth_sessions', 'memories', 'favorites', 'user_settings', 'trips', 'trip_memories'];
  const has = (list) => list.every((name) => tables.has(name));
  return json({
    ok: has(required),
    checks: {
      storage_ready: has(required),
      authentication_ready: has(['users', 'auth_sessions']),
      personal_data_ready: has(['memories', 'favorites', 'user_settings', 'trips', 'trip_memories']),
      journal_mode: journalMode,
    },
  });
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

async function emailAvailable(url, env) {
  const emailRaw = V.queryString(url, 'email', { minLength: 3, maxLength: 120 });
  const normalized = V.normalizeEmail(emailRaw);
  if (!V.isValidEmail(normalized)) throw new HttpError(400, '이메일 주소를 확인해 주세요.');
  const exists = await env.DB.prepare('SELECT 1 AS found FROM users WHERE email=?').bind(normalized).first();
  return json({ available: !exists });
}

async function signup(request, env) {
  const body = await readJsonBody(request);
  const item = V.parseAuthBody(body);
  const name = item.name.trim();
  const email = V.normalizeEmail(item.email);
  const password = item.password;
  if (V.charLen(name) < 2 || V.charLen(name) > 40) {
    throw new HttpError(400, '이름은 2자 이상 40자 이하로 입력해 주세요.');
  }
  if (V.charLen(email) > 120 || !V.isValidEmail(email)) {
    throw new HttpError(400, '이메일 주소를 확인해 주세요.');
  }
  const passwordLength = V.charLen(password);
  if (passwordLength < 8 || passwordLength > 128 || !/[A-Za-z]/.test(password) || !/\p{Nd}/u.test(password)) {
    throw new HttpError(400, '비밀번호는 영문과 숫자를 포함해 8자 이상으로 입력해 주세요.');
  }
  const existing = await env.DB.prepare('SELECT 1 AS found FROM users WHERE email=?').bind(email).first();
  if (existing) throw new HttpError(409, '이미 가입된 이메일이에요. 로그인해 주세요.');
  const userId = tokenUrlSafe(18);
  const salt = tokenHex(16);
  const hash = await passwordHash(password, salt);
  try {
    await env.DB.prepare('INSERT INTO users(id,name,email,password_hash,password_salt) VALUES(?,?,?,?,?)')
      .bind(userId, name, email, hash, salt)
      .run();
  } catch (error) {
    if (error && /unique/i.test(String(error.message || ''))) {
      throw new HttpError(409, '이미 가입된 이메일이에요. 로그인해 주세요.');
    }
    throw error;
  }
  clearLoginFailures;
  await clearLoginFailures(env, email);
  const token = await issueSession(env, userId);
  return json({ token, user: { name, email } });
}

async function login(request, env) {
  const body = await readJsonBody(request);
  const item = V.parseAuthBody(body);
  const email = V.normalizeEmail(item.email);
  const remaining = await loginLockRemaining(env, email);
  if (remaining > 0) {
    throw new HttpError(429, `로그인 시도가 너무 많아요. ${remaining}초 후 다시 시도해 주세요.`, { 'Retry-After': String(remaining) });
  }
  const row = await env.DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
  let matched = false;
  if (row) matched = await verifyPassword(item.password, row.password_salt, row.password_hash);
  if (!row || !matched) {
    const locked = await recordLoginFailure(env, email);
    if (locked) {
      throw new HttpError(429, `로그인 시도가 너무 많아요. ${locked}초 후 다시 시도해 주세요.`, { 'Retry-After': String(locked) });
    }
    throw new HttpError(401, '이메일 또는 비밀번호가 맞지 않아요.');
  }
  await clearLoginFailures(env, email);
  const token = await issueSession(env, row.id);
  return json({ token, user: { name: row.name, email: row.email } });
}

async function me(request, env) {
  const userId = await currentUser(request, env);
  const row = await env.DB.prepare('SELECT name,email FROM users WHERE id=?').bind(userId).first();
  if (!row) throw new HttpError(401, '계정을 찾을 수 없어요.');
  return json({ name: row.name, email: row.email });
}

async function logout(request, env) {
  const token = (request.headers.get('X-User-Id') || '').trim().slice(0, 160);
  const now = nowSeconds();
  const statements = [];
  if (token) statements.push(env.DB.prepare('DELETE FROM auth_sessions WHERE token=?').bind(token));
  statements.push(env.DB.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').bind(now));
  if (statements.length === 1) await statements[0].run();
  else await env.DB.batch(statements);
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Places
// ---------------------------------------------------------------------------

async function addressSearch(url) {
  const keyword = V.queryString(url, 'keyword', { minLength: 1, maxLength: 100 });
  const query = keyword.trim();
  if (V.charLen(query) < 2) throw new HttpError(400, '검색어를 두 글자 이상 입력해 주세요.');
  return json(await geocodeAddress(query));
}

async function reverseAddress(url) {
  const lat = V.queryFloat(url, 'lat', { ge: 33, le: 39 });
  const lng = V.queryFloat(url, 'lng', { ge: 124, le: 132 });
  return json(await reverseGeocode(lat, lng));
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

async function getSettings(request, env) {
  const userId = await currentUser(request, env);
  await env.DB.prepare('INSERT OR IGNORE INTO user_settings(user_id) VALUES (?)').bind(userId).run();
  const row = await env.DB.prepare('SELECT theme,font_scale,background,sidebar_style,density,card_style FROM user_settings WHERE user_id=?').bind(userId).first();
  return json(row);
}

async function putSettings(request, env) {
  const body = await readJsonBody(request);
  const item = V.parseSettingsBody(body);
  const userId = await currentUser(request, env);
  if (!['sand', 'forest', 'ocean', 'plum', 'sunset'].includes(item.theme)
    || !['compact', 'normal', 'large'].includes(item.font_scale)
    || !['paper', 'soft', 'plain', 'dawn', 'grid'].includes(item.background)
    || !['glass', 'midnight', 'linen'].includes(item.sidebar_style)
    || !['airy', 'cozy', 'compact'].includes(item.density)
    || !['rounded', 'soft', 'square'].includes(item.card_style)) {
    throw new HttpError(400, '설정값을 확인해 주세요.');
  }
  await env.DB.prepare(
    'INSERT INTO user_settings(user_id,theme,font_scale,background,sidebar_style,density,card_style,updated_at) VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP) '
    + 'ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,font_scale=excluded.font_scale,background=excluded.background,sidebar_style=excluded.sidebar_style,density=excluded.density,card_style=excluded.card_style,updated_at=CURRENT_TIMESTAMP',
  ).bind(userId, item.theme, item.font_scale, item.background, item.sidebar_style, item.density, item.card_style).run();
  return json({
    theme: item.theme, font_scale: item.font_scale, background: item.background,
    sidebar_style: item.sidebar_style, density: item.density, card_style: item.card_style,
  });
}

// ---------------------------------------------------------------------------
// Memories
// ---------------------------------------------------------------------------

function chunks(values, size) {
  const result = [];
  for (let i = 0; i < values.length; i += size) result.push(values.slice(i, i + size));
  return result;
}

async function listMemories(request, env) {
  const userId = await currentUser(request, env);
  const rows = (await env.DB.prepare('SELECT * FROM memories WHERE user_id=? ORDER BY visit_date DESC,id DESC').bind(userId).all()).results;
  return json(rows);
}

async function createMemory(request, env) {
  const body = await readJsonBody(request);
  const item = V.parseMemoryBody(body);
  const userId = await currentUser(request, env);
  const data = V.validateMemory(item);
  const result = await env.DB.prepare(
    'INSERT INTO memories(user_id,place_name,address,visit_date,note,emotion,image_url,lat,lng,memory_title,place_category,companion,rating,is_private) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
  ).bind(
    userId, data.place_name, data.address, data.visit_date, data.note, data.emotion, data.image_url,
    data.lat, data.lng, data.memory_title, data.place_category, data.companion, data.rating, data.is_private,
  ).run();
  const row = await env.DB.prepare('SELECT * FROM memories WHERE id=?').bind(result.meta.last_row_id).first();
  return json(row);
}

async function updateMemory(request, env, rawId) {
  const memoryId = V.pathInt(rawId, 'memory_id');
  const body = await readJsonBody(request);
  const item = V.parseMemoryBody(body);
  const userId = await currentUser(request, env);
  const data = V.validateMemory(item);
  const result = await env.DB.prepare(
    'UPDATE memories SET place_name=?,address=?,visit_date=?,note=?,emotion=?,image_url=?,lat=?,lng=?,memory_title=?,place_category=?,companion=?,rating=?,is_private=? WHERE id=? AND user_id=?',
  ).bind(
    data.place_name, data.address, data.visit_date, data.note, data.emotion, data.image_url,
    data.lat, data.lng, data.memory_title, data.place_category, data.companion, data.rating, data.is_private,
    memoryId, userId,
  ).run();
  if (!result.meta.changes) throw new HttpError(404, '기록을 찾을 수 없어요.');
  const row = await env.DB.prepare('SELECT * FROM memories WHERE id=?').bind(memoryId).first();
  return json(row);
}

async function deleteMemory(request, env, rawId) {
  const memoryId = V.pathInt(rawId, 'memory_id');
  const userId = await currentUser(request, env);
  const result = await env.DB.prepare('DELETE FROM memories WHERE id=? AND user_id=?').bind(memoryId, userId).run();
  if (!result.meta.changes) throw new HttpError(404, '기록을 찾을 수 없어요.');
  await env.DB.prepare('DELETE FROM trip_memories WHERE memory_id=?').bind(memoryId).run();
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

async function listFavorites(request, env) {
  const userId = await currentUser(request, env);
  const rows = (await env.DB.prepare('SELECT * FROM favorites WHERE user_id=? ORDER BY id DESC').bind(userId).all()).results;
  return json(rows);
}

async function createFavorite(request, env) {
  const body = await readJsonBody(request);
  const item = V.parseFavoriteBody(body);
  const userId = await currentUser(request, env);
  const data = V.validateFavorite(item);
  const old = await env.DB.prepare('SELECT * FROM favorites WHERE user_id=? AND title=?').bind(userId, data.title).first();
  if (old) return json({ ...old, exists: true });
  let result;
  try {
    result = await env.DB.prepare(
      'INSERT INTO favorites(user_id,title,category,region,description,lat,lng) VALUES(?,?,?,?,?,?,?)',
    ).bind(userId, data.title, data.category, data.region, data.description, data.lat, data.lng).run();
  } catch (error) {
    if (error && /unique/i.test(String(error.message || ''))) {
      const row = await env.DB.prepare('SELECT * FROM favorites WHERE user_id=? AND title=?').bind(userId, data.title).first();
      if (!row) throw new HttpError(409, '즐겨찾기를 저장하지 못했어요. 다시 시도해 주세요.');
      return json({ ...row, exists: true });
    }
    throw error;
  }
  const row = await env.DB.prepare('SELECT * FROM favorites WHERE id=?').bind(result.meta.last_row_id).first();
  return json(row);
}

async function deleteFavorite(request, env, rawId) {
  const favoriteId = V.pathInt(rawId, 'favorite_id');
  const userId = await currentUser(request, env);
  const result = await env.DB.prepare('DELETE FROM favorites WHERE id=? AND user_id=?').bind(favoriteId, userId).run();
  if (!result.meta.changes) throw new HttpError(404, '즐겨찾기를 찾을 수 없어요.');
  return json({ ok: true });
}

// ---------------------------------------------------------------------------
// Trips (travel routes)
// ---------------------------------------------------------------------------

const TRIP_MEMORY_COLUMNS = 'tm.trip_id AS link_trip_id, tm.sort_order AS link_sort_order, m.id, m.place_name, m.memory_title, m.visit_date, m.emotion, m.address, m.place_category, m.rating, m.note, m.lat, m.lng, m.image_url';

function memorySummary(row) {
  return {
    id: row.id, place_name: row.place_name, memory_title: row.memory_title,
    visit_date: row.visit_date, emotion: row.emotion, address: row.address,
    place_category: row.place_category, rating: row.rating, note: row.note,
    lat: row.lat, lng: row.lng, image_url: row.image_url,
  };
}

async function tripDetails(env, userId, tripId = null) {
  const trips = tripId === null
    ? (await env.DB.prepare('SELECT * FROM trips WHERE user_id=? ORDER BY start_date DESC, id DESC').bind(userId).all()).results
    : (await env.DB.prepare('SELECT * FROM trips WHERE user_id=? AND id=?').bind(userId, tripId).all()).results;
  if (!trips.length) return [];
  const grouped = new Map();
  for (const chunk of chunks(trips.map((trip) => trip.id), 80)) {
    const placeholders = chunk.map(() => '?').join(',');
    const rows = (await env.DB.prepare(
      `SELECT ${TRIP_MEMORY_COLUMNS} FROM trip_memories tm `
      + 'JOIN trips t ON t.id=tm.trip_id AND t.user_id=? '
      + 'JOIN memories m ON m.id=tm.memory_id AND m.user_id=? '
      + `WHERE tm.trip_id IN (${placeholders}) ORDER BY tm.trip_id, tm.sort_order, tm.memory_id`,
    ).bind(userId, userId, ...chunk).all()).results;
    for (const row of rows) {
      const key = row.link_trip_id;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(memorySummary(row));
    }
  }
  return trips.map((trip) => {
    const memories = grouped.get(trip.id) || [];
    return {
      ...trip,
      memory_ids: memories.map((memory) => memory.id),
      memories,
      memory_count: memories.length,
    };
  });
}

async function ownedMemoryIds(env, userId, memoryIds) {
  if (!memoryIds.length) return [];
  const valid = new Set();
  for (const chunk of chunks(memoryIds, 80)) {
    const placeholders = chunk.map(() => '?').join(',');
    const rows = (await env.DB.prepare(`SELECT id FROM memories WHERE user_id=? AND id IN (${placeholders})`)
      .bind(userId, ...chunk).all()).results;
    for (const row of rows) valid.add(row.id);
  }
  const missing = memoryIds.filter((memoryId) => !valid.has(memoryId));
  if (missing.length) {
    throw new HttpError(400, '연결할 추억을 찾을 수 없어요. 기록을 확인한 뒤 다시 시도해 주세요.');
  }
  return memoryIds;
}

async function listTrips(request, env) {
  const userId = await currentUser(request, env);
  return json(await tripDetails(env, userId));
}

async function getTrip(request, env, rawId) {
  const tripId = V.pathInt(rawId, 'trip_id');
  const userId = await currentUser(request, env);
  const found = await tripDetails(env, userId, tripId);
  if (!found.length) throw new HttpError(404, '여행 일정을 찾을 수 없어요.');
  return json(found[0]);
}

async function createTrip(request, env) {
  const body = await readJsonBody(request);
  const item = V.parseTripBody(body);
  const userId = await currentUser(request, env);
  const data = V.validateTrip(item);
  const memoryIds = await ownedMemoryIds(env, userId, data.memory_ids);
  const result = await env.DB.prepare('INSERT INTO trips(user_id,title,start_date,end_date,note) VALUES(?,?,?,?,?)')
    .bind(userId, data.title, data.start_date, data.end_date, data.note).run();
  const tripId = result.meta.last_row_id;
  if (memoryIds.length) {
    await env.DB.batch(memoryIds.map((memoryId, order) => env.DB.prepare(
      'INSERT INTO trip_memories(trip_id,memory_id,sort_order) VALUES(?,?,?)',
    ).bind(tripId, memoryId, order)));
  }
  return json((await tripDetails(env, userId, tripId))[0]);
}

async function updateTrip(request, env, rawId) {
  const tripId = V.pathInt(rawId, 'trip_id');
  const body = await readJsonBody(request);
  const item = V.parseTripBody(body);
  const userId = await currentUser(request, env);
  const data = V.validateTrip(item);
  const existing = await env.DB.prepare('SELECT 1 AS found FROM trips WHERE id=? AND user_id=?').bind(tripId, userId).first();
  if (!existing) throw new HttpError(404, '여행 일정을 찾을 수 없어요.');
  const memoryIds = await ownedMemoryIds(env, userId, data.memory_ids);
  const statements = [
    env.DB.prepare('UPDATE trips SET title=?,start_date=?,end_date=?,note=? WHERE id=? AND user_id=?')
      .bind(data.title, data.start_date, data.end_date, data.note, tripId, userId),
    env.DB.prepare('DELETE FROM trip_memories WHERE trip_id=?').bind(tripId),
    ...memoryIds.map((memoryId, order) => env.DB.prepare(
      'INSERT INTO trip_memories(trip_id,memory_id,sort_order) VALUES(?,?,?)',
    ).bind(tripId, memoryId, order)),
  ];
  await env.DB.batch(statements);
  return json((await tripDetails(env, userId, tripId))[0]);
}

async function deleteTrip(request, env, rawId) {
  const tripId = V.pathInt(rawId, 'trip_id');
  const userId = await currentUser(request, env);
  const result = await env.DB.prepare('DELETE FROM trips WHERE id=? AND user_id=?').bind(tripId, userId).run();
  if (!result.meta.changes) throw new HttpError(404, '여행 일정을 찾을 수 없어요.');
  await env.DB.prepare('DELETE FROM trip_memories WHERE trip_id=?').bind(tripId).run();
  return json({ ok: true });
}
