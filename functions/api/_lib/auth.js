// 인증: 비밀번호 해시(PBKDF2-HMAC-SHA256) + 세션 토큰(auth_sessions 테이블)
// backend/main.py 의 password_hash / issue_session / current_user 와 동일한 동작:
//  * salt: 16바이트 hex(32자)
//  * hash: PBKDF2-HMAC-SHA256, 32바이트 → hex(64자)
//    (로컬 FastAPI 는 210,000회지만 Cloudflare Workers Web Crypto 는 PBKDF2 반복 횟수 상한이
//     100,000회라서('iteration counts above 100000 are not supported') Pages Functions 는 상한인 100,000회를 쓴다.
//     D1 데이터베이스가 별도라 기존 해시와의 호환 문제는 없다.)
//  * 토큰: secrets.token_urlsafe(48) 과 같은 48바이트 base64url(패딩 없음, 64자)
import { HttpError } from './http.js';

const encoder = new TextEncoder();
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;
const PBKDF2_ITERATIONS = 100000;

export const nowSeconds = () => Math.floor(Date.now() / 1000);

function bytesToHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// secrets.token_urlsafe(nbytes)
export function tokenUrlSafe(nbytes) {
  const bytes = new Uint8Array(nbytes);
  crypto.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

// secrets.token_hex(nbytes)
export function tokenHex(nbytes) {
  const bytes = new Uint8Array(nbytes);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function passwordHash(password, salt) {
  const saltBytes = hexToBytes(salt);
  if (!saltBytes) throw new Error('invalid password salt');
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: PBKDF2_ITERATIONS },
    keyMaterial,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

export async function verifyPassword(password, salt, expectedHash) {
  const actual = await passwordHash(password, salt);
  return timingSafeEqualStrings(expectedHash, actual);
}

export async function issueSession(env, userId) {
  const token = tokenUrlSafe(48);
  const now = nowSeconds();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').bind(now),
    env.DB.prepare('INSERT INTO auth_sessions(token,user_id,expires_at) VALUES(?,?,?)').bind(token, userId, now + SESSION_TTL_SECONDS),
  ]);
  return token;
}

export async function currentUser(request, env) {
  const token = (request.headers.get('X-User-Id') || '').trim();
  if (!token || token.length > 160) throw new HttpError(401, '로그인이 필요해요.');
  const row = await env.DB.prepare('SELECT user_id FROM auth_sessions WHERE token=? AND expires_at>?')
    .bind(token, nowSeconds())
    .first();
  if (!row) throw new HttpError(401, '로그인 시간이 만료되었어요. 다시 로그인해 주세요.');
  return row.user_id;
}

// ---------------------------------------------------------------------------
// 로그인 무차별 대입 보호 (이메일별 실패 횟수 추적)
// backend/main.py 는 프로세스 메모리에 기억하지만, Pages Functions 는 요청이 여러 isolate 로
// 분산될 수 있어 D1 의 login_attempts 테이블에 보관한다. 규칙(기본 5회/60초 잠금, 300초 실패 창)과
// 응답 코드·메시지·Retry-After 헤더는 동일하다.
// ---------------------------------------------------------------------------

function loginConfig(env) {
  return {
    maxFailures: Number.parseInt(env.LOGIN_MAX_FAILURES || '5', 10) || 5,
    lockSeconds: Number.parseInt(env.LOGIN_LOCK_SECONDS || '60', 10) || 60,
    failureWindow: Number.parseInt(env.LOGIN_FAILURE_WINDOW || '300', 10) || 300,
  };
}

async function pruneLoginAttempts(env, nowMs, failureWindowMs) {
  await env.DB.prepare('DELETE FROM login_attempts WHERE locked_until<=? AND last_attempt<?')
    .bind(nowMs / 1000, (nowMs - failureWindowMs) / 1000)
    .run();
}

export async function loginLockRemaining(env, email) {
  const row = await env.DB.prepare('SELECT locked_until FROM login_attempts WHERE email=?').bind(email).first();
  if (!row) return 0;
  const now = Date.now();
  const remaining = row.locked_until * 1000 - now;
  if (remaining > 0) return Math.ceil(remaining / 1000);
  if (row.locked_until && remaining <= 0) {
    await env.DB.prepare('DELETE FROM login_attempts WHERE email=?').bind(email).run();
  }
  return 0;
}

export async function recordLoginFailure(env, email) {
  const { maxFailures, lockSeconds, failureWindow } = loginConfig(env);
  const now = Date.now();
  const row = await env.DB.prepare('SELECT failures, first_attempt, last_attempt, locked_until FROM login_attempts WHERE email=?').bind(email).first();
  let failures = 0;
  let first = now;
  let lockedUntil = 0;
  if (row && !(row.locked_until && row.locked_until * 1000 <= now) && (now - row.first_attempt * 1000 <= failureWindow * 1000)) {
    failures = row.failures;
    first = row.first_attempt * 1000;
  }
  failures += 1;
  let lockedSeconds = 0;
  if (failures >= maxFailures) {
    lockedUntil = (now + lockSeconds * 1000) / 1000;
    failures = 0;
    first = now;
    lockedSeconds = lockSeconds;
  }
  await env.DB.prepare(
    'INSERT INTO login_attempts(email,failures,first_attempt,last_attempt,locked_until) VALUES(?,?,?,?,?) '
    + 'ON CONFLICT(email) DO UPDATE SET failures=excluded.failures,first_attempt=excluded.first_attempt,last_attempt=excluded.last_attempt,locked_until=excluded.locked_until',
  ).bind(email, failures, first / 1000, now / 1000, lockedUntil).run();
  await pruneLoginAttempts(env, now, failureWindow * 1000);
  return lockedSeconds;
}

export async function clearLoginFailures(env, email) {
  await env.DB.prepare('DELETE FROM login_attempts WHERE email=?').bind(email).run();
}
