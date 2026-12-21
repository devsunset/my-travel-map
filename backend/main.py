import hashlib
import hmac
import json
import math
import os
import re
import secrets
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException, Query
from pydantic import BaseModel, Field

DB_PATH = os.getenv('APP_DB_PATH', '').strip() or str(Path(__file__).resolve().parent.parent / 'data' / 'app.db')

SESSION_TTL_SECONDS = 60 * 60 * 24 * 14
EMOTIONS = ('행복', '설렘', '힐링', '감동', '즐거움', '아쉬움', '다시 가고 싶은 곳')
EMAIL_PATTERN = re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$')
DATE_PATTERN = re.compile(r'^\d{4}-\d{2}-\d{2}$')

# In-memory brute-force protection for /api/auth/login (per normalized email).
LOGIN_MAX_FAILURES = int(os.getenv('LOGIN_MAX_FAILURES', '5'))
LOGIN_LOCK_SECONDS = int(os.getenv('LOGIN_LOCK_SECONDS', '60'))
LOGIN_FAILURE_WINDOW = int(os.getenv('LOGIN_FAILURE_WINDOW', '300'))
_login_attempts: dict[str, dict] = {}
_login_lock = threading.Lock()

# Nominatim usage policy: identify the app, ask for Korean names, cache for 5 minutes
# and never send more than one request per second.
NOMINATIM_BASE = 'https://nominatim.openstreetmap.org'
NOMINATIM_HEADERS = {
    'User-Agent': 'GuseokGuseokTravelJournal/1.0 (personal travel journal)',
    'Accept': 'application/json',
    'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.5',
}
NOMINATIM_CACHE_TTL = 300
NOMINATIM_MIN_INTERVAL = 1.0
NOMINATIM_CACHE_LIMIT = 512
_nominatim_lock = threading.Lock()
_nominatim_last_call = 0.0
_nominatim_cache: dict[tuple, tuple[float, object]] = {}


def get_db():
    os.makedirs(os.path.dirname(os.path.abspath(DB_PATH)), exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA journal_mode=WAL')
    conn.execute('PRAGMA busy_timeout=5000')
    conn.execute('PRAGMA foreign_keys=ON')
    return conn


@contextmanager
def db():
    conn = get_db()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def add_column(conn, table: str, column: str, definition: str):
    try:
        conn.execute(f'ALTER TABLE {table} ADD COLUMN {column} {definition}')
    except sqlite3.OperationalError:
        pass


def init_db():
    with db() as conn:
        # Remove the retired integration's generated placeholder restaurant data.
        conn.execute('DROP TABLE IF EXISTS dfp_409a8935')
        conn.execute('''CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP)''')
        conn.execute('''CREATE TABLE IF NOT EXISTS auth_sessions (
          token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL,
          created_at TEXT DEFAULT CURRENT_TIMESTAMP)''')
        conn.execute('CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id)')
        conn.execute('''CREATE TABLE IF NOT EXISTS memories (
          id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, place_name TEXT NOT NULL,
          address TEXT NOT NULL DEFAULT '', visit_date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
          emotion TEXT NOT NULL, image_url TEXT NOT NULL DEFAULT '', lat REAL NOT NULL, lng REAL NOT NULL,
          memory_title TEXT NOT NULL DEFAULT '', place_category TEXT NOT NULL DEFAULT '여행지',
          companion TEXT NOT NULL DEFAULT '', rating INTEGER NOT NULL DEFAULT 0,
          is_private INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP)''')
        for column, definition in [
          ('memory_title', "TEXT NOT NULL DEFAULT ''"), ('place_category', "TEXT NOT NULL DEFAULT '여행지'"),
          ('companion', "TEXT NOT NULL DEFAULT ''"), ('rating', 'INTEGER NOT NULL DEFAULT 0'),
          ('is_private', 'INTEGER NOT NULL DEFAULT 1')]:
            add_column(conn, 'memories', column, definition)
        conn.execute('CREATE INDEX IF NOT EXISTS idx_memories_user ON memories(user_id)')
        conn.execute('''CREATE TABLE IF NOT EXISTS favorites (
          id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, title TEXT NOT NULL,
          category TEXT NOT NULL, region TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
          lat REAL NOT NULL, lng REAL NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(user_id, title))''')
        conn.execute('''CREATE TABLE IF NOT EXISTS user_settings (
          user_id TEXT PRIMARY KEY, theme TEXT NOT NULL DEFAULT 'sand', font_scale TEXT NOT NULL DEFAULT 'normal',
          background TEXT NOT NULL DEFAULT 'paper', sidebar_style TEXT NOT NULL DEFAULT 'glass',
          density TEXT NOT NULL DEFAULT 'airy', card_style TEXT NOT NULL DEFAULT 'rounded',
          updated_at TEXT DEFAULT CURRENT_TIMESTAMP)''')
        for column, default in [('sidebar_style', "'glass'"), ('density', "'airy'"), ('card_style', "'rounded'")]:
            add_column(conn, 'user_settings', column, f'TEXT NOT NULL DEFAULT {default}')
        conn.execute('''CREATE TABLE IF NOT EXISTS trips (
          id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, title TEXT NOT NULL,
          start_date TEXT NOT NULL, end_date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
          created_at TEXT DEFAULT CURRENT_TIMESTAMP)''')
        conn.execute('CREATE INDEX IF NOT EXISTS idx_trips_user ON trips(user_id)')
        conn.execute('''CREATE TABLE IF NOT EXISTS trip_memories (
          trip_id INTEGER NOT NULL, memory_id INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY(trip_id, memory_id))''')
        conn.execute('CREATE INDEX IF NOT EXISTS idx_trip_memories_trip ON trip_memories(trip_id)')


# ---------------------------------------------------------------------------
# Validation helpers
# ---------------------------------------------------------------------------

def clean_text(value: str | None, label: str, max_length: int, required: bool = False) -> str:
    text = (value or '').strip()
    if required and not text:
        raise HTTPException(status_code=400, detail=f'{label}을(를) 입력해 주세요.')
    if len(text) > max_length:
        raise HTTPException(status_code=400, detail=f'{label}은(는) {max_length}자 이하로 입력해 주세요.')
    return text


def is_valid_date(value: str) -> bool:
    if not isinstance(value, str) or not DATE_PATTERN.match(value):
        return False
    try:
        datetime.strptime(value, '%Y-%m-%d')
        return True
    except ValueError:
        return False


def clean_date(value: str, label: str) -> str:
    text = (value or '').strip()
    if not is_valid_date(text):
        raise HTTPException(status_code=400, detail=f'{label}은 YYYY-MM-DD 형식의 올바른 날짜로 입력해 주세요.')
    return text


def clean_coordinate(value: float, label: str, minimum: float, maximum: float) -> float:
    if value is None or not isinstance(value, (int, float)) or isinstance(value, bool) or not math.isfinite(value):
        raise HTTPException(status_code=400, detail=f'{label} 좌표를 확인해 주세요.')
    if value < minimum or value > maximum:
        raise HTTPException(status_code=400, detail=f'{label} 좌표는 {minimum:g}부터 {maximum:g} 사이여야 해요.')
    return float(value)


def clean_image_url(value: str | None) -> str:
    url = (value or '').strip()
    if not url:
        return ''
    if len(url) > 2048:
        raise HTTPException(status_code=400, detail='대표 이미지 URL은 2048자 이하로 입력해 주세요.')
    if any(char.isspace() for char in url):
        raise HTTPException(status_code=400, detail='대표 이미지 URL에 공백이 들어갈 수 없어요.')
    try:
        parsed = urllib.parse.urlsplit(url)
    except ValueError:
        raise HTTPException(status_code=400, detail='대표 이미지 URL을 확인해 주세요.')
    if parsed.scheme.lower() not in ('http', 'https') or not parsed.netloc:
        raise HTTPException(status_code=400, detail='대표 이미지 URL은 http:// 또는 https:// 주소만 사용할 수 있어요.')
    return url


def clean_unique_ids(values: list[int], limit: int = 200) -> list[int]:
    seen: set[int] = set()
    result: list[int] = []
    for value in values or []:
        if not isinstance(value, int) or isinstance(value, bool):
            raise HTTPException(status_code=400, detail='연결할 추억 번호를 확인해 주세요.')
        if value not in seen:
            seen.add(value)
            result.append(value)
    if len(result) > limit:
        raise HTTPException(status_code=400, detail=f'한 일정에는 추억을 {limit}개까지 연결할 수 있어요.')
    return result


def current_user(x_user_id: str | None) -> str:
    token = (x_user_id or '').strip()
    if not token or len(token) > 160:
        raise HTTPException(status_code=401, detail='로그인이 필요해요.')
    with db() as conn:
        row = conn.execute('SELECT user_id FROM auth_sessions WHERE token=? AND expires_at>?', (token, int(time.time()))).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail='로그인 시간이 만료되었어요. 다시 로그인해 주세요.')
    return row['user_id']


def password_hash(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), bytes.fromhex(salt), 210000).hex()


def issue_session(user_id: str) -> str:
    token = secrets.token_urlsafe(48)
    with db() as conn:
        conn.execute('DELETE FROM auth_sessions WHERE expires_at<=?', (int(time.time()),))
        conn.execute('INSERT INTO auth_sessions(token,user_id,expires_at) VALUES(?,?,?)', (token, user_id, int(time.time()) + SESSION_TTL_SECONDS))
    return token


def prune_login_attempts(now: float):
    if len(_login_attempts) <= 2000:
        return
    for key, entry in list(_login_attempts.items()):
        if entry['locked_until'] <= now and now - entry['last'] > LOGIN_FAILURE_WINDOW:
            _login_attempts.pop(key, None)


def login_lock_remaining(email: str) -> int:
    with _login_lock:
        entry = _login_attempts.get(email)
        if not entry:
            return 0
        remaining = entry['locked_until'] - time.time()
        if remaining > 0:
            return int(math.ceil(remaining))
        if entry['locked_until'] and remaining <= 0:
            _login_attempts.pop(email, None)
        return 0


def record_login_failure(email: str) -> int:
    now = time.time()
    with _login_lock:
        entry = _login_attempts.get(email)
        if not entry or (entry['locked_until'] and entry['locked_until'] <= now) or now - entry['first'] > LOGIN_FAILURE_WINDOW:
            entry = {'failures': 0, 'first': now, 'last': now, 'locked_until': 0.0}
            _login_attempts[email] = entry
        entry['failures'] += 1
        entry['last'] = now
        if entry['failures'] >= LOGIN_MAX_FAILURES:
            entry['locked_until'] = now + LOGIN_LOCK_SECONDS
            entry['failures'] = 0
            entry['first'] = now
            prune_login_attempts(now)
            return LOGIN_LOCK_SECONDS
    prune_login_attempts(now)
    return 0


def clear_login_failures(email: str):
    with _login_lock:
        _login_attempts.pop(email, None)


# ---------------------------------------------------------------------------
# Nominatim (address search / reverse geocoding)
# ---------------------------------------------------------------------------

def fetch_json(url: str, params: dict):
    try:
        query = urllib.parse.urlencode(params, safe='%')
        request = urllib.request.Request(f'{url}{"&" if "?" in url else "?"}{query}', headers=NOMINATIM_HEADERS)
        with urllib.request.urlopen(request, timeout=12) as response:
            raw = response.read().decode('utf-8')
            try:
                return json.loads(raw)
            except json.JSONDecodeError:
                raise HTTPException(status_code=502, detail='주소 검색 서비스가 올바른 응답을 보내지 않았어요.')
    except HTTPException:
        raise
    except urllib.error.HTTPError as error:
        try:
            payload = json.loads(error.read().decode('utf-8'))
            header = payload.get('response', {}).get('header', {}) if isinstance(payload, dict) else {}
            message = header.get('resultMsg') or payload.get('message')
        except Exception:
            message = ''
        if error.code in (401, 403):
            raise HTTPException(status_code=502, detail=f'주소 검색 서비스가 요청을 거부했어요.{f" 서비스 메시지: {message}" if message else ""}')
        if error.code == 429:
            raise HTTPException(status_code=429, detail='주소 검색 요청이 잠시 몰렸어요. 잠시 후 다시 시도해 주세요.')
        raise HTTPException(status_code=502, detail=f'주소 검색 서비스 요청이 실패했어요.{f" 서비스 메시지: {message}" if message else ""}')
    except (urllib.error.URLError, TimeoutError):
        raise HTTPException(status_code=502, detail='주소 검색 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
    except Exception:
        raise HTTPException(status_code=502, detail='주소 검색 결과를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')


def nominatim_get(path: str, params: dict, cache_key: tuple):
    global _nominatim_last_call
    now = time.time()
    cached = _nominatim_cache.get(cache_key)
    if cached and cached[0] > now:
        return cached[1]
    with _nominatim_lock:
        now = time.time()
        cached = _nominatim_cache.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]
        wait = NOMINATIM_MIN_INTERVAL - (now - _nominatim_last_call)
        if wait > 0:
            time.sleep(wait)
        try:
            payload = fetch_json(f'{NOMINATIM_BASE}{path}', params)
        finally:
            _nominatim_last_call = time.time()
        _nominatim_cache[cache_key] = (time.time() + NOMINATIM_CACHE_TTL, payload)
        if len(_nominatim_cache) > NOMINATIM_CACHE_LIMIT:
            clock = time.time()
            for key, (expires, _) in list(_nominatim_cache.items()):
                if expires <= clock:
                    _nominatim_cache.pop(key, None)
            while len(_nominatim_cache) > NOMINATIM_CACHE_LIMIT:
                _nominatim_cache.pop(next(iter(_nominatim_cache)))
        return payload


def geocode_address(keyword: str):
    query = keyword.strip()
    params = {'q': query, 'format': 'jsonv2', 'limit': 7, 'countrycodes': 'kr', 'addressdetails': 1, 'accept-language': 'ko'}
    payload = nominatim_get('/search', params, ('search', query.lower()))
    if not isinstance(payload, list):
        raise HTTPException(status_code=502, detail='주소 검색 결과를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
    results = []
    for row in payload:
        if not isinstance(row, dict):
            continue
        try:
            lat, lng = float(row['lat']), float(row['lon'])
        except (KeyError, TypeError, ValueError):
            continue
        display = (row.get('display_name') or query).strip()
        title = (row.get('name') or display.split(',')[0] or query).strip()
        results.append({
            'id': f"address-{row.get('place_id')}",
            'title': title,
            'category': '주소',
            'region': '주소 검색',
            'address': display,
            'description': '주소 검색 결과예요.',
            'lat': lat,
            'lng': lng,
        })
    return results


def reverse_geocode(lat: float, lng: float):
    params = {'lat': f'{lat:.6f}', 'lon': f'{lng:.6f}', 'format': 'jsonv2', 'zoom': 18, 'addressdetails': 1, 'accept-language': 'ko'}
    payload = nominatim_get('/reverse', params, ('reverse', f'{lat:.6f}', f'{lng:.6f}'))
    if not isinstance(payload, dict):
        raise HTTPException(status_code=502, detail='지도 위치의 주소를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
    if payload.get('error'):
        raise HTTPException(status_code=404, detail='지도 위치의 주소를 찾지 못했어요.')
    details, address = payload.get('address') or {}, (payload.get('display_name') or '').strip()
    name = (payload.get('name') or details.get('tourism') or details.get('amenity') or details.get('building') or details.get('road') or '선택한 지도 위치').strip()
    return {
        'id': f'map-{lat:.6f}-{lng:.6f}',
        'title': name,
        'category': '주소',
        'region': details.get('state') or details.get('city') or details.get('province') or '지도 위치',
        'address': address,
        'description': '지도에서 선택한 위치예요.',
        'lat': lat,
        'lng': lng,
    }


# ---------------------------------------------------------------------------
# Models
# ---------------------------------------------------------------------------

class AuthIn(BaseModel):
    name: str = ''
    email: str
    password: str


class MemoryIn(BaseModel):
    place_name: str
    address: str = ''
    visit_date: str
    note: str = ''
    emotion: str
    image_url: str = ''
    lat: float
    lng: float
    memory_title: str = ''
    place_category: str = '여행지'
    companion: str = ''
    rating: int = 0
    is_private: bool = True


class FavoriteIn(BaseModel):
    title: str
    category: str
    region: str
    description: str = ''
    lat: float
    lng: float


class SettingsIn(BaseModel):
    theme: str = 'sand'
    font_scale: str = 'normal'
    background: str = 'paper'
    sidebar_style: str = 'glass'
    density: str = 'airy'
    card_style: str = 'rounded'


class TripIn(BaseModel):
    title: str
    start_date: str
    end_date: str
    note: str = ''
    memory_ids: list[int] = Field(default_factory=list)


def validate_memory(item: MemoryIn) -> dict:
    place_name = clean_text(item.place_name, '장소명', 120, required=True)
    address = clean_text(item.address, '주소', 300)
    visit_date = clean_date(item.visit_date, '방문일')
    note = clean_text(item.note, '메모', 2000)
    emotion = clean_text(item.emotion, '감정', 30, required=True)
    if emotion not in EMOTIONS:
        raise HTTPException(status_code=400, detail='오늘의 감정은 목록에 있는 값으로 선택해 주세요.')
    image_url = clean_image_url(item.image_url)
    lat = clean_coordinate(item.lat, '위도', -90, 90)
    lng = clean_coordinate(item.lng, '경도', -180, 180)
    memory_title = clean_text(item.memory_title, '추억 제목', 120)
    place_category = clean_text(item.place_category, '장소 분류', 30) or '여행지'
    companion = clean_text(item.companion, '함께한 사람', 50)
    rating = item.rating
    if rating < 0 or rating > 5:
        raise HTTPException(status_code=400, detail='만족도는 0점부터 5점까지 선택할 수 있어요.')
    return {
        'place_name': place_name, 'address': address, 'visit_date': visit_date, 'note': note,
        'emotion': emotion, 'image_url': image_url, 'lat': lat, 'lng': lng,
        'memory_title': memory_title, 'place_category': place_category, 'companion': companion,
        'rating': rating, 'is_private': int(bool(item.is_private)),
    }


def validate_favorite(item: FavoriteIn) -> dict:
    title = clean_text(item.title, '장소명', 200, required=True)
    category = clean_text(item.category, '분류', 50, required=True)
    region = clean_text(item.region, '지역', 60, required=True)
    description = clean_text(item.description, '설명', 1000)
    lat = clean_coordinate(item.lat, '위도', -90, 90)
    lng = clean_coordinate(item.lng, '경도', -180, 180)
    return {'title': title, 'category': category, 'region': region, 'description': description, 'lat': lat, 'lng': lng}


def validate_trip(item: TripIn) -> dict:
    title = clean_text(item.title, '여행 제목', 80, required=True)
    start_date = clean_date(item.start_date, '시작일')
    end_date = clean_date(item.end_date, '종료일')
    if end_date < start_date:
        raise HTTPException(status_code=400, detail='여행 종료일은 시작일보다 빠를 수 없어요.')
    note = clean_text(item.note, '여행 후기', 1000)
    memory_ids = clean_unique_ids(item.memory_ids)
    return {'title': title, 'start_date': start_date, 'end_date': end_date, 'note': note, 'memory_ids': memory_ids}


def owned_memory_ids(conn, user_id: str, memory_ids: list[int]) -> list[int]:
    if not memory_ids:
        return []
    placeholders = ','.join('?' for _ in memory_ids)
    rows = conn.execute(f'SELECT id FROM memories WHERE user_id=? AND id IN ({placeholders})', (user_id, *memory_ids)).fetchall()
    valid = {row['id'] for row in rows}
    missing = [memory_id for memory_id in memory_ids if memory_id not in valid]
    if missing:
        raise HTTPException(status_code=400, detail='연결할 추억을 찾을 수 없어요. 기록을 확인한 뒤 다시 시도해 주세요.')
    return memory_ids


TRIP_MEMORY_COLUMNS = 'tm.trip_id AS link_trip_id, tm.sort_order AS link_sort_order, m.id, m.place_name, m.memory_title, m.visit_date, m.emotion, m.address, m.place_category, m.rating, m.note, m.lat, m.lng, m.image_url'


def trip_details(conn, user_id: str, trip_id: int | None = None) -> list[dict]:
    if trip_id is None:
        trips = conn.execute('SELECT * FROM trips WHERE user_id=? ORDER BY start_date DESC, id DESC', (user_id,)).fetchall()
    else:
        trips = conn.execute('SELECT * FROM trips WHERE user_id=? AND id=?', (user_id, trip_id)).fetchall()
    if not trips:
        return []
    trip_ids = [trip['id'] for trip in trips]
    placeholders = ','.join('?' for _ in trip_ids)
    rows = conn.execute(
        f'SELECT {TRIP_MEMORY_COLUMNS} FROM trip_memories tm '
        f'JOIN trips t ON t.id=tm.trip_id AND t.user_id=? '
        f'JOIN memories m ON m.id=tm.memory_id AND m.user_id=? '
        f'WHERE tm.trip_id IN ({placeholders}) ORDER BY tm.trip_id, tm.sort_order, tm.memory_id',
        (user_id, user_id, *trip_ids),
    ).fetchall()
    grouped: dict[int, list[dict]] = {}
    for row in rows:
        record = dict(row)
        grouped.setdefault(record.pop('link_trip_id'), []).append({
            'id': record['id'], 'place_name': record['place_name'], 'memory_title': record['memory_title'],
            'visit_date': record['visit_date'], 'emotion': record['emotion'], 'address': record['address'],
            'place_category': record['place_category'], 'rating': record['rating'], 'note': record['note'],
            'lat': record['lat'], 'lng': record['lng'], 'image_url': record['image_url'],
        })
    result = []
    for trip in trips:
        payload = dict(trip)
        memories = grouped.get(trip['id'], [])
        payload['memory_ids'] = [memory['id'] for memory in memories]
        payload['memories'] = memories
        payload['memory_count'] = len(memories)
        result.append(payload)
    return result


app = FastAPI(title='구석구석 여행 기록 API', version='1.1.0')
init_db()


# ---------------------------------------------------------------------------
# Health / QA
# ---------------------------------------------------------------------------

@app.get('/api/health')
def health():
    return {'ok': True}


@app.get('/api/qa/status')
def qa_status():
    with db() as conn:
        tables = {row['name'] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        journal_mode = conn.execute('PRAGMA journal_mode').fetchone()[0]
        required = {'users', 'auth_sessions', 'memories', 'favorites', 'user_settings', 'trips', 'trip_memories'}
    return {
        'ok': required.issubset(tables),
        'checks': {
            'storage_ready': required.issubset(tables),
            'authentication_ready': {'users', 'auth_sessions'}.issubset(tables),
            'personal_data_ready': {'memories', 'favorites', 'user_settings', 'trips', 'trip_memories'}.issubset(tables),
            'journal_mode': journal_mode,
        },
    }


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

@app.get('/api/auth/email-available')
def email_available(email: str = Query(min_length=3, max_length=120)):
    normalized = email.strip().lower()
    if not EMAIL_PATTERN.match(normalized):
        raise HTTPException(status_code=400, detail='이메일 주소를 확인해 주세요.')
    with db() as conn:
        exists = conn.execute('SELECT 1 FROM users WHERE email=?', (normalized,)).fetchone()
    return {'available': not bool(exists)}


@app.post('/api/auth/signup')
def signup(item: AuthIn):
    name, email, password = item.name.strip(), item.email.strip().lower(), item.password
    if len(name) < 2 or len(name) > 40:
        raise HTTPException(status_code=400, detail='이름은 2자 이상 40자 이하로 입력해 주세요.')
    if len(email) > 120 or not EMAIL_PATTERN.match(email):
        raise HTTPException(status_code=400, detail='이메일 주소를 확인해 주세요.')
    if len(password) < 8 or len(password) > 128 or not any(char.isalpha() and char.isascii() for char in password) or not any(char.isdigit() for char in password):
        raise HTTPException(status_code=400, detail='비밀번호는 영문과 숫자를 포함해 8자 이상으로 입력해 주세요.')
    user_id, salt = secrets.token_urlsafe(18), secrets.token_hex(16)
    with db() as conn:
        if conn.execute('SELECT 1 FROM users WHERE email=?', (email,)).fetchone():
            raise HTTPException(status_code=409, detail='이미 가입된 이메일이에요. 로그인해 주세요.')
        try:
            conn.execute('INSERT INTO users(id,name,email,password_hash,password_salt) VALUES(?,?,?,?,?)', (user_id, name, email, password_hash(password, salt), salt))
        except sqlite3.IntegrityError:
            raise HTTPException(status_code=409, detail='이미 가입된 이메일이에요. 로그인해 주세요.')
    clear_login_failures(email)
    return {'token': issue_session(user_id), 'user': {'name': name, 'email': email}}


@app.post('/api/auth/login')
def login(item: AuthIn):
    email = item.email.strip().lower()
    remaining = login_lock_remaining(email)
    if remaining > 0:
        raise HTTPException(status_code=429, detail=f'로그인 시도가 너무 많아요. {remaining}초 후 다시 시도해 주세요.', headers={'Retry-After': str(remaining)})
    with db() as conn:
        row = conn.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
    if not row or not hmac.compare_digest(row['password_hash'], password_hash(item.password, row['password_salt'])):
        locked = record_login_failure(email)
        if locked:
            raise HTTPException(status_code=429, detail=f'로그인 시도가 너무 많아요. {locked}초 후 다시 시도해 주세요.', headers={'Retry-After': str(locked)})
        raise HTTPException(status_code=401, detail='이메일 또는 비밀번호가 맞지 않아요.')
    clear_login_failures(email)
    return {'token': issue_session(row['id']), 'user': {'name': row['name'], 'email': row['email']}}


@app.get('/api/auth/me')
def me(x_user_id: str | None = Header(default=None)):
    user_id = current_user(x_user_id)
    with db() as conn:
        row = conn.execute('SELECT name,email FROM users WHERE id=?', (user_id,)).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail='계정을 찾을 수 없어요.')
    return dict(row)


@app.post('/api/auth/logout')
def logout(x_user_id: str | None = Header(default=None)):
    token = (x_user_id or '').strip()[:160]
    now = int(time.time())
    with db() as conn:
        if token:
            conn.execute('DELETE FROM auth_sessions WHERE token=?', (token,))
        conn.execute('DELETE FROM auth_sessions WHERE expires_at<=?', (now,))
    return {'ok': True}


# ---------------------------------------------------------------------------
# Places
# ---------------------------------------------------------------------------

@app.get('/api/places/address')
def address_search(keyword: str = Query(min_length=1, max_length=100)):
    query = keyword.strip()
    if len(query) < 2:
        raise HTTPException(status_code=400, detail='검색어를 두 글자 이상 입력해 주세요.')
    return geocode_address(query)


@app.get('/api/places/reverse')
def reverse_address(lat: float = Query(ge=33, le=39), lng: float = Query(ge=124, le=132)):
    return reverse_geocode(lat, lng)


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------

@app.get('/api/settings')
def get_settings(x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        conn.execute('INSERT OR IGNORE INTO user_settings(user_id) VALUES (?)', (user,))
        row = conn.execute('SELECT theme,font_scale,background,sidebar_style,density,card_style FROM user_settings WHERE user_id=?', (user,)).fetchone()
    return dict(row)


@app.put('/api/settings')
def put_settings(item: SettingsIn, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    if (item.theme not in ('sand', 'forest', 'ocean', 'plum', 'sunset')
            or item.font_scale not in ('compact', 'normal', 'large')
            or item.background not in ('paper', 'soft', 'plain', 'dawn', 'grid')
            or item.sidebar_style not in ('glass', 'midnight', 'linen')
            or item.density not in ('airy', 'cozy', 'compact')
            or item.card_style not in ('rounded', 'soft', 'square')):
        raise HTTPException(status_code=400, detail='설정값을 확인해 주세요.')
    with db() as conn:
        conn.execute(
            'INSERT INTO user_settings(user_id,theme,font_scale,background,sidebar_style,density,card_style,updated_at) VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP) '
            'ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,font_scale=excluded.font_scale,background=excluded.background,sidebar_style=excluded.sidebar_style,density=excluded.density,card_style=excluded.card_style,updated_at=CURRENT_TIMESTAMP',
            (user, item.theme, item.font_scale, item.background, item.sidebar_style, item.density, item.card_style),
        )
    return item.model_dump()


# ---------------------------------------------------------------------------
# Memories
# ---------------------------------------------------------------------------

@app.get('/api/memories')
def list_memories(x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        rows = conn.execute('SELECT * FROM memories WHERE user_id=? ORDER BY visit_date DESC,id DESC', (user,)).fetchall()
    return [dict(row) for row in rows]


@app.post('/api/memories')
def create_memory(item: MemoryIn, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    data = validate_memory(item)
    with db() as conn:
        cur = conn.execute(
            'INSERT INTO memories(user_id,place_name,address,visit_date,note,emotion,image_url,lat,lng,memory_title,place_category,companion,rating,is_private) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
            (user, data['place_name'], data['address'], data['visit_date'], data['note'], data['emotion'], data['image_url'], data['lat'], data['lng'], data['memory_title'], data['place_category'], data['companion'], data['rating'], data['is_private']),
        )
        row = conn.execute('SELECT * FROM memories WHERE id=?', (cur.lastrowid,)).fetchone()
    return dict(row)


@app.put('/api/memories/{memory_id}')
def update_memory(memory_id: int, item: MemoryIn, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    data = validate_memory(item)
    with db() as conn:
        result = conn.execute(
            'UPDATE memories SET place_name=?,address=?,visit_date=?,note=?,emotion=?,image_url=?,lat=?,lng=?,memory_title=?,place_category=?,companion=?,rating=?,is_private=? WHERE id=? AND user_id=?',
            (data['place_name'], data['address'], data['visit_date'], data['note'], data['emotion'], data['image_url'], data['lat'], data['lng'], data['memory_title'], data['place_category'], data['companion'], data['rating'], data['is_private'], memory_id, user),
        )
        if not result.rowcount:
            raise HTTPException(status_code=404, detail='기록을 찾을 수 없어요.')
        row = conn.execute('SELECT * FROM memories WHERE id=?', (memory_id,)).fetchone()
    return dict(row)


@app.delete('/api/memories/{memory_id}')
def delete_memory(memory_id: int, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        if not conn.execute('DELETE FROM memories WHERE id=? AND user_id=?', (memory_id, user)).rowcount:
            raise HTTPException(status_code=404, detail='기록을 찾을 수 없어요.')
        conn.execute('DELETE FROM trip_memories WHERE memory_id=?', (memory_id,))
    return {'ok': True}


# ---------------------------------------------------------------------------
# Favorites
# ---------------------------------------------------------------------------

@app.get('/api/favorites')
def list_favorites(x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        rows = conn.execute('SELECT * FROM favorites WHERE user_id=? ORDER BY id DESC', (user,)).fetchall()
    return [dict(row) for row in rows]


@app.post('/api/favorites')
def create_favorite(item: FavoriteIn, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    data = validate_favorite(item)
    with db() as conn:
        old = conn.execute('SELECT * FROM favorites WHERE user_id=? AND title=?', (user, data['title'])).fetchone()
        if old:
            payload = dict(old)
            payload['exists'] = True
            return payload
        try:
            cur = conn.execute(
                'INSERT INTO favorites(user_id,title,category,region,description,lat,lng) VALUES(?,?,?,?,?,?,?)',
                (user, data['title'], data['category'], data['region'], data['description'], data['lat'], data['lng']),
            )
        except sqlite3.IntegrityError:
            row = conn.execute('SELECT * FROM favorites WHERE user_id=? AND title=?', (user, data['title'])).fetchone()
            if not row:
                raise HTTPException(status_code=409, detail='즐겨찾기를 저장하지 못했어요. 다시 시도해 주세요.')
            payload = dict(row)
            payload['exists'] = True
            return payload
        row = conn.execute('SELECT * FROM favorites WHERE id=?', (cur.lastrowid,)).fetchone()
    return dict(row)


@app.delete('/api/favorites/{favorite_id}')
def delete_favorite(favorite_id: int, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        if not conn.execute('DELETE FROM favorites WHERE id=? AND user_id=?', (favorite_id, user)).rowcount:
            raise HTTPException(status_code=404, detail='즐겨찾기를 찾을 수 없어요.')
    return {'ok': True}


# ---------------------------------------------------------------------------
# Trips (travel routes)
# ---------------------------------------------------------------------------

@app.get('/api/trips')
def list_trips(x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        return trip_details(conn, user)


@app.get('/api/trips/{trip_id}')
def get_trip(trip_id: int, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        found = trip_details(conn, user, trip_id)
    if not found:
        raise HTTPException(status_code=404, detail='여행 일정을 찾을 수 없어요.')
    return found[0]


@app.post('/api/trips')
def create_trip(item: TripIn, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    data = validate_trip(item)
    with db() as conn:
        memory_ids = owned_memory_ids(conn, user, data['memory_ids'])
        cur = conn.execute(
            'INSERT INTO trips(user_id,title,start_date,end_date,note) VALUES(?,?,?,?,?)',
            (user, data['title'], data['start_date'], data['end_date'], data['note']),
        )
        trip_id = cur.lastrowid
        for order, memory_id in enumerate(memory_ids):
            conn.execute('INSERT INTO trip_memories(trip_id,memory_id,sort_order) VALUES(?,?,?)', (trip_id, memory_id, order))
        return trip_details(conn, user, trip_id)[0]


@app.put('/api/trips/{trip_id}')
def update_trip(trip_id: int, item: TripIn, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    data = validate_trip(item)
    with db() as conn:
        if not conn.execute('SELECT 1 FROM trips WHERE id=? AND user_id=?', (trip_id, user)).fetchone():
            raise HTTPException(status_code=404, detail='여행 일정을 찾을 수 없어요.')
        memory_ids = owned_memory_ids(conn, user, data['memory_ids'])
        conn.execute(
            'UPDATE trips SET title=?,start_date=?,end_date=?,note=? WHERE id=? AND user_id=?',
            (data['title'], data['start_date'], data['end_date'], data['note'], trip_id, user),
        )
        conn.execute('DELETE FROM trip_memories WHERE trip_id=?', (trip_id,))
        for order, memory_id in enumerate(memory_ids):
            conn.execute('INSERT INTO trip_memories(trip_id,memory_id,sort_order) VALUES(?,?,?)', (trip_id, memory_id, order))
        return trip_details(conn, user, trip_id)[0]


@app.delete('/api/trips/{trip_id}')
def delete_trip(trip_id: int, x_user_id: str | None = Header(default=None)):
    user = current_user(x_user_id)
    with db() as conn:
        if not conn.execute('DELETE FROM trips WHERE id=? AND user_id=?', (trip_id, user)).rowcount:
            raise HTTPException(status_code=404, detail='여행 일정을 찾을 수 없어요.')
        conn.execute('DELETE FROM trip_memories WHERE trip_id=?', (trip_id,))
    return {'ok': True}
