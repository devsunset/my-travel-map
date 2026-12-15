import hashlib
import hmac
import secrets
import os
import sqlite3
import urllib.parse
import urllib.request
import json
import time
from pathlib import Path
from fastapi import FastAPI, Header, HTTPException, Query
from pydantic import BaseModel
DB_PATH = os.getenv('APP_DB_PATH', '').strip() or str(Path(__file__).resolve().parent.parent / 'data' / 'app.db')
def get_db():
    os.makedirs(os.path.dirname(os.path.abspath(DB_PATH)), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn
def add_column(conn, table: str, column: str, definition: str):
    try:
        conn.execute(f'ALTER TABLE {table} ADD COLUMN {column} {definition}')
    except sqlite3.OperationalError:
        pass
def init_db():
    with get_db() as conn:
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
        conn.execute('''CREATE TABLE IF NOT EXISTS trip_memories (
          trip_id INTEGER NOT NULL, memory_id INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY(trip_id, memory_id))''')
def current_user(x_user_id: str | None):
    token = (x_user_id or '').strip()
    if not token or len(token) > 160:
        raise HTTPException(status_code=401, detail='로그인이 필요해요.')
    with get_db() as conn:
        row = conn.execute('SELECT user_id FROM auth_sessions WHERE token=? AND expires_at>?', (token, int(time.time()))).fetchone()
    if not row:
        raise HTTPException(status_code=401, detail='로그인 시간이 만료되었어요. 다시 로그인해 주세요.')
    return row['user_id']
def password_hash(password: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), bytes.fromhex(salt), 210000).hex()
def issue_session(user_id: str) -> str:
    token = secrets.token_urlsafe(48)
    with get_db() as conn:
        conn.execute('DELETE FROM auth_sessions WHERE expires_at<=?', (int(time.time()),))
        conn.execute('INSERT INTO auth_sessions(token,user_id,expires_at) VALUES(?,?,?)', (token, user_id, int(time.time()) + 60 * 60 * 24 * 14))
    return token
def fetch_json(url: str, params: dict):
    try:
        query = urllib.parse.urlencode(params, safe='%')
        request = urllib.request.Request(f'{url}{"&" if "?" in url else "?"}{query}', headers={'User-Agent': 'GuseokGuseokTravelJournal/1.0', 'Accept': 'application/json'})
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
        raise HTTPException(status_code=502, detail=f'주소 검색 서비스 요청이 실패했어요.{f" 서비스 메시지: {message}" if message else ""}')
    except (urllib.error.URLError, TimeoutError):
        raise HTTPException(status_code=502, detail='주소 검색 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
    except Exception:
        raise HTTPException(status_code=502, detail='주소 검색 결과를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
def geocode_address(keyword: str):
    payload = fetch_json('https://nominatim.openstreetmap.org/search', {'q': keyword, 'format': 'jsonv2', 'limit': 7, 'countrycodes': 'kr'})
    return [{'id': f"address-{row.get('place_id')}", 'title': row.get('display_name', keyword).split(',')[0], 'category': '주소', 'region': '주소 검색', 'address': row.get('display_name', ''), 'description': '주소 검색 결과예요.', 'lat': float(row['lat']), 'lng': float(row['lon'])} for row in payload]
def reverse_geocode(lat, lng):
    payload = fetch_json('https://nominatim.openstreetmap.org/reverse', {'lat': f'{lat:.6f}', 'lon': f'{lng:.6f}', 'format': 'jsonv2', 'zoom': 18})
    details, address = payload.get('address') or {}, (payload.get('display_name') or '').strip()
    name = (payload.get('name') or details.get('tourism') or details.get('amenity') or details.get('building') or details.get('road') or '선택한 지도 위치').strip()
    return {'id': f'map-{lat:.6f}-{lng:.6f}', 'title': name, 'category': '주소', 'region': details.get('state') or details.get('city') or '지도 위치', 'address': address, 'description': '지도에서 선택한 위치예요.', 'lat': lat, 'lng': lng}
app = FastAPI()
init_db()
class AuthIn(BaseModel):
    name: str = ''
    email: str
    password: str
class MemoryIn(BaseModel):
    place_name: str; address: str = ''; visit_date: str; note: str = ''; emotion: str; image_url: str = ''; lat: float; lng: float
    memory_title: str = ''; place_category: str = '여행지'; companion: str = ''; rating: int = 0; is_private: bool = True
class FavoriteIn(BaseModel): title: str; category: str; region: str; description: str = ''; lat: float; lng: float
class SettingsIn(BaseModel): theme: str = 'sand'; font_scale: str = 'normal'; background: str = 'paper'; sidebar_style: str = 'glass'; density: str = 'airy'; card_style: str = 'rounded'
class TripIn(BaseModel): title: str; start_date: str; end_date: str; note: str = ''; memory_ids: list[int] = []
@app.get('/api/health')
def health(): return {'ok': True}
@app.get('/api/qa/status')
def qa_status():
    with get_db() as conn:
        tables = {row['name'] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        required = {'users', 'auth_sessions', 'memories', 'favorites', 'user_settings', 'trips', 'trip_memories'}
    return {
        'ok': required.issubset(tables),
        'checks': {
            'storage_ready': required.issubset(tables),
            'authentication_ready': {'users', 'auth_sessions'}.issubset(tables),
            'personal_data_ready': {'memories', 'favorites', 'user_settings', 'trips', 'trip_memories'}.issubset(tables),
        },
    }
@app.get('/api/auth/email-available')
def email_available(email: str = Query(min_length=3, max_length=120)):
    normalized = email.strip().lower()
    if '@' not in normalized or '.' not in normalized.split('@')[-1]:
        raise HTTPException(status_code=400, detail='이메일 주소를 확인해 주세요.')
    with get_db() as conn:
        exists = conn.execute('SELECT 1 FROM users WHERE email=?', (normalized,)).fetchone()
    return {'available': not bool(exists)}
@app.post('/api/auth/signup')
def signup(item: AuthIn):
    name, email, password = item.name.strip(), item.email.strip().lower(), item.password
    if len(name) < 2 or len(name) > 40: raise HTTPException(status_code=400, detail='이름은 2자 이상 40자 이하로 입력해 주세요.')
    if '@' not in email or len(email) > 120: raise HTTPException(status_code=400, detail='이메일 주소를 확인해 주세요.')
    if len(password) < 8 or len(password) > 128 or not any(char.isalpha() and char.isascii() for char in password) or not any(char.isdigit() for char in password): raise HTTPException(status_code=400, detail='비밀번호는 영문과 숫자를 포함해 8자 이상으로 입력해 주세요.')
    user_id, salt = secrets.token_urlsafe(18), secrets.token_hex(16)
    with get_db() as conn:
        if conn.execute('SELECT 1 FROM users WHERE email=?', (email,)).fetchone(): raise HTTPException(status_code=409, detail='이미 가입된 이메일이에요. 로그인해 주세요.')
        conn.execute('INSERT INTO users(id,name,email,password_hash,password_salt) VALUES(?,?,?,?,?)', (user_id, name, email, password_hash(password, salt), salt))
    return {'token': issue_session(user_id), 'user': {'name': name, 'email': email}}
@app.post('/api/auth/login')
def login(item: AuthIn):
    email = item.email.strip().lower()
    with get_db() as conn: row = conn.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
    if not row or not hmac.compare_digest(row['password_hash'], password_hash(item.password, row['password_salt'])): raise HTTPException(status_code=401, detail='이메일 또는 비밀번호가 맞지 않아요.')
    return {'token': issue_session(row['id']), 'user': {'name': row['name'], 'email': row['email']}}
@app.get('/api/auth/me')
def me(x_user_id: str | None = Header(default=None)):
    user_id = current_user(x_user_id)
    with get_db() as conn: row = conn.execute('SELECT name,email FROM users WHERE id=?', (user_id,)).fetchone()
    if not row: raise HTTPException(status_code=401, detail='계정을 찾을 수 없어요.')
    return dict(row)
@app.post('/api/auth/logout')
def logout(x_user_id: str | None = Header(default=None)):
    token = (x_user_id or '').strip()
    with get_db() as conn: conn.execute('DELETE FROM auth_sessions WHERE token=?', (token,))
    return {'ok': True}
@app.get('/api/places/address')
def address_search(keyword:str=Query(min_length=2,max_length=100)): return geocode_address(keyword)
@app.get('/api/places/reverse')
def reverse_address(lat:float=Query(ge=33,le=39),lng:float=Query(ge=124,le=132)): return reverse_geocode(lat,lng)
@app.get('/api/settings')
def get_settings(x_user_id:str|None=Header(default=None)):
    user=current_user(x_user_id)
    with get_db() as conn:
        conn.execute('INSERT OR IGNORE INTO user_settings(user_id) VALUES (?)',(user,)); row=conn.execute('SELECT theme,font_scale,background,sidebar_style,density,card_style FROM user_settings WHERE user_id=?',(user,)).fetchone()
    return dict(row)
@app.put('/api/settings')
def put_settings(item:SettingsIn,x_user_id:str|None=Header(default=None)):
    if item.theme not in ('sand','forest','ocean','plum','sunset') or item.font_scale not in ('compact','normal','large') or item.background not in ('paper','soft','plain','dawn','grid') or item.sidebar_style not in ('glass','midnight','linen') or item.density not in ('airy','cozy','compact') or item.card_style not in ('rounded','soft','square'): raise HTTPException(status_code=400,detail='설정값을 확인해 주세요.')
    with get_db() as conn: conn.execute('INSERT INTO user_settings(user_id,theme,font_scale,background,sidebar_style,density,card_style,updated_at) VALUES (?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET theme=excluded.theme,font_scale=excluded.font_scale,background=excluded.background,sidebar_style=excluded.sidebar_style,density=excluded.density,card_style=excluded.card_style,updated_at=CURRENT_TIMESTAMP',(current_user(x_user_id),item.theme,item.font_scale,item.background,item.sidebar_style,item.density,item.card_style))
    return item.model_dump()
@app.get('/api/memories')
def list_memories(x_user_id:str|None=Header(default=None)):
    with get_db() as conn: rows=conn.execute('SELECT * FROM memories WHERE user_id=? ORDER BY visit_date DESC,id DESC',(current_user(x_user_id),)).fetchall()
    return [dict(x) for x in rows]
@app.post('/api/memories')
def create_memory(item:MemoryIn,x_user_id:str|None=Header(default=None)):
    if not item.place_name.strip() or not item.visit_date or not item.emotion: raise HTTPException(status_code=400,detail='필수 항목을 입력해 주세요.')
    if item.rating < 0 or item.rating > 5: raise HTTPException(status_code=400,detail='만족도는 0점부터 5점까지 선택할 수 있어요.')
    with get_db() as conn:
        cur=conn.execute('INSERT INTO memories(user_id,place_name,address,visit_date,note,emotion,image_url,lat,lng,memory_title,place_category,companion,rating,is_private) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(current_user(x_user_id),item.place_name.strip(),item.address.strip(),item.visit_date,item.note.strip(),item.emotion,item.image_url,item.lat,item.lng,item.memory_title.strip(),item.place_category.strip() or '여행지',item.companion.strip(),item.rating,int(item.is_private))); row=conn.execute('SELECT * FROM memories WHERE id=?',(cur.lastrowid,)).fetchone()
    return dict(row)
@app.put('/api/memories/{memory_id}')
def update_memory(memory_id:int,item:MemoryIn,x_user_id:str|None=Header(default=None)):
    if item.rating < 0 or item.rating > 5: raise HTTPException(status_code=400,detail='만족도는 0점부터 5점까지 선택할 수 있어요.')
    user=current_user(x_user_id)
    with get_db() as conn:
        r=conn.execute('UPDATE memories SET place_name=?,address=?,visit_date=?,note=?,emotion=?,image_url=?,lat=?,lng=?,memory_title=?,place_category=?,companion=?,rating=?,is_private=? WHERE id=? AND user_id=?',(item.place_name.strip(),item.address.strip(),item.visit_date,item.note.strip(),item.emotion,item.image_url,item.lat,item.lng,item.memory_title.strip(),item.place_category.strip() or '여행지',item.companion.strip(),item.rating,int(item.is_private),memory_id,user))
        if not r.rowcount: raise HTTPException(status_code=404,detail='기록을 찾을 수 없어요.')
        row=conn.execute('SELECT * FROM memories WHERE id=?',(memory_id,)).fetchone()
    return dict(row)
@app.delete('/api/memories/{memory_id}')
def delete_memory(memory_id:int,x_user_id:str|None=Header(default=None)):
    with get_db() as conn:
        user=current_user(x_user_id)
        if not conn.execute('DELETE FROM memories WHERE id=? AND user_id=?',(memory_id,user)).rowcount: raise HTTPException(status_code=404,detail='기록을 찾을 수 없어요.')
        conn.execute('DELETE FROM trip_memories WHERE memory_id=?',(memory_id,))
    return {'ok':True}
@app.get('/api/favorites')
def list_favorites(x_user_id:str|None=Header(default=None)):
    with get_db() as conn: rows=conn.execute('SELECT * FROM favorites WHERE user_id=? ORDER BY id DESC',(current_user(x_user_id),)).fetchall()
    return [dict(x) for x in rows]
@app.post('/api/favorites')
def create_favorite(item:FavoriteIn,x_user_id:str|None=Header(default=None)):
    user=current_user(x_user_id)
    with get_db() as conn:
        old=conn.execute('SELECT id FROM favorites WHERE user_id=? AND title=?',(user,item.title)).fetchone()
        if old:return {'id':old['id'],'exists':True}
        cur=conn.execute('INSERT INTO favorites(user_id,title,category,region,description,lat,lng) VALUES(?,?,?,?,?,?,?)',(user,item.title,item.category,item.region,item.description,item.lat,item.lng)); row=conn.execute('SELECT * FROM favorites WHERE id=?',(cur.lastrowid,)).fetchone()
    return dict(row)
@app.delete('/api/favorites/{favorite_id}')
def delete_favorite(favorite_id:int,x_user_id:str|None=Header(default=None)):
    with get_db() as conn:
        if not conn.execute('DELETE FROM favorites WHERE id=? AND user_id=?',(favorite_id,current_user(x_user_id))).rowcount: raise HTTPException(status_code=404,detail='즐겨찾기를 찾을 수 없어요.')
    return {'ok':True}
@app.get('/api/trips')
def list_trips(x_user_id:str|None=Header(default=None)):
    user=current_user(x_user_id)
    with get_db() as conn:
        rows=conn.execute('SELECT t.*, COUNT(tm.memory_id) AS memory_count FROM trips t LEFT JOIN trip_memories tm ON t.id=tm.trip_id WHERE t.user_id=? GROUP BY t.id ORDER BY t.start_date DESC,t.id DESC',(user,)).fetchall()
    return [dict(row) for row in rows]
@app.post('/api/trips')
def create_trip(item:TripIn,x_user_id:str|None=Header(default=None)):
    user=current_user(x_user_id)
    if not item.title.strip() or not item.start_date or not item.end_date: raise HTTPException(status_code=400,detail='여행 제목과 기간을 입력해 주세요.')
    if item.end_date < item.start_date: raise HTTPException(status_code=400,detail='여행 종료일은 시작일보다 빠를 수 없어요.')
    with get_db() as conn:
        cur=conn.execute('INSERT INTO trips(user_id,title,start_date,end_date,note) VALUES(?,?,?,?,?)',(user,item.title.strip(),item.start_date,item.end_date,item.note.strip()))
        valid={row['id'] for row in conn.execute('SELECT id FROM memories WHERE user_id=? AND id IN ({})'.format(','.join('?' for _ in item.memory_ids) or 'NULL'),(user,*item.memory_ids)).fetchall()} if item.memory_ids else set()
        for order,memory_id in enumerate(item.memory_ids):
            if memory_id in valid: conn.execute('INSERT INTO trip_memories(trip_id,memory_id,sort_order) VALUES(?,?,?)',(cur.lastrowid,memory_id,order))
        row=conn.execute('SELECT * FROM trips WHERE id=?',(cur.lastrowid,)).fetchone()
    return dict(row)
@app.delete('/api/trips/{trip_id}')
def delete_trip(trip_id:int,x_user_id:str|None=Header(default=None)):
    user=current_user(x_user_id)
    with get_db() as conn:
        if not conn.execute('DELETE FROM trips WHERE id=? AND user_id=?',(trip_id,user)).rowcount: raise HTTPException(status_code=404,detail='여행 일정을 찾을 수 없어요.')
        conn.execute('DELETE FROM trip_memories WHERE trip_id=?',(trip_id,))
    return {'ok':True}
