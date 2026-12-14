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
from datetime import datetime, date
from fastapi import FastAPI, Header, HTTPException, Query
from pydantic import BaseModel
DB_PATH = os.getenv('APP_DB_PATH', '').strip() or str(Path(__file__).resolve().parent.parent / 'data' / 'app.db')
def env_value(*names: str) -> str:
    for name in names:
        value = os.getenv(name, '').strip()
        if value:
            return value
    return ''
TOUR_API_KEY = env_value('TOUR_API_KEY', 'TOURAPI_API_KEY', 'TOUR_SERVICE_KEY', 'KOREA_CONNECT_TOUR_API_KEY')
KMA_API_KEY = env_value('KMA_API_KEY', 'WEATHER_API_KEY', 'KMA_SERVICE_KEY', 'KOREA_CONNECT_WEATHER_API_KEY')
KORAIL_API_KEY = os.getenv('KORAIL_API_KEY', '').strip()
BUS_API_KEY = os.getenv('BUS_API_KEY', '').strip()
FERRY_API_KEY = os.getenv('FERRY_API_KEY', '').strip()
TIDE_API_KEY = os.getenv('TIDE_API_KEY', '').strip()
KORAIL_API_URL = os.getenv('KORAIL_API_URL', '').strip()
BUS_API_URL = os.getenv('BUS_API_URL', '').strip()
FERRY_API_URL = os.getenv('FERRY_API_URL', '').strip()
TIDE_API_URL = os.getenv('TIDE_API_URL', '').strip()
FACILITY_API_KEY = os.getenv('FACILITY_API_KEY', '').strip()
FACILITY_API_URL = os.getenv('FACILITY_API_URL', '').strip()
CITY_TOUR_API_KEY = os.getenv('CITY_TOUR_API_KEY', '').strip()
CITY_TOUR_API_URL = os.getenv('CITY_TOUR_API_URL', '').strip()
_cache: dict[str, tuple[float, object]] = {}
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
        conn.execute('''CREATE TABLE IF NOT EXISTS dfp_409a8935 (
          id INTEGER PRIMARY KEY AUTOINCREMENT, header TEXT, resultCode TEXT, resultMsg TEXT, body TEXT, items TEXT, item TEXT,
          title TEXT, description TEXT, subDescription TEXT, reference TEXT, rights TEXT, source TEXT, spatial TEXT,
          dataStdDt TEXT, dataOfferInst TEXT, rstrNm TEXT, rstrBhfNm TEXT, rstrAsstnNm TEXT, rstrClNm TEXT,
          rstrRoadAddr TEXT, rstrLnbrAddr TEXT, rstrPnu TEXT, rstrLatPos TEXT, rstrLotPos TEXT, rstrGidCd TEXT,
          rstrInfoStdDt TEXT, numOfRows TEXT, pageNo TEXT, totalCount TEXT)''')
        if conn.execute('SELECT COUNT(*) FROM dfp_409a8935').fetchone()[0] == 0:
            seed_city_tour_restaurants(conn)
def seed_city_tour_restaurants(conn):
    rows = [
      ('서울 도심 순환 시티투어','도심 주요 명소와 함께 즐기는 한식 코스','서울특별시','서울식당','본점','한식','서울특별시 중구 세종대로 1','37.5665','126.9780'),
      ('서울 야경 시티투어','야경 명소와 함께 즐기는 식사 코스','서울특별시','한강식당','여의도점','양식','서울특별시 영등포구 여의대로 1','37.5219','126.9245'),
      ('부산 해안 시티투어','해안 풍경과 함께 즐기는 지역 음식 코스','부산광역시','바다한상','해운대점','해산물','부산광역시 해운대구 해운대해변로 1','35.1587','129.1604'),
      ('부산 원도심 시티투어','원도심 산책과 함께하는 식사 코스','부산광역시','골목식당','남포점','분식','부산광역시 중구 광복로 1','35.0982','129.0301'),
      ('대구 근대골목 시티투어','근대골목과 함께 즐기는 지역 음식 코스','대구광역시','골목한끼','중구점','한식','대구광역시 중구 국채보상로 1','35.8714','128.6014'),
      ('인천 개항장 시티투어','개항장 문화거리와 연계한 식사 코스','인천광역시','항구밥상','중구점','중식','인천광역시 중구 차이나타운로 1','37.4740','126.6169'),
      ('광주 예술여행 시티투어','예술 공간과 함께 즐기는 남도 음식 코스','광주광역시','남도정','동구점','한식','광주광역시 동구 예술길 1','35.1461','126.9220'),
      ('대전 과학 시티투어','과학 문화 공간과 함께 즐기는 식사 코스','대전광역시','과학밥상','유성점','양식','대전광역시 유성구 대덕대로 1','36.3741','127.3865'),
      ('울산 산업문화 시티투어','산업문화 공간과 함께하는 지역 음식 코스','울산광역시','고래식당','남구점','해산물','울산광역시 남구 장생포고래로 1','35.5048','129.3850'),
      ('세종 호수공원 시티투어','호수공원 산책과 함께 즐기는 식사 코스','세종특별자치시','호수한상','어진점','한식','세종특별자치시 다솜로 1','36.5041','127.2490'),
      ('경기 역사 시티투어','역사 문화 공간과 연계한 식사 코스','경기도','성곽식당','수원점','한식','경기도 수원시 팔달구 정조로 1','37.2804','127.0140'),
      ('강원 자연 시티투어','자연 풍경과 함께 즐기는 지역 음식 코스','강원특별자치도','산골밥상','춘천점','한식','강원특별자치도 춘천시 중앙로 1','37.8813','127.7300'),
      ('충북 문화 시티투어','문화 공간과 함께 즐기는 식사 코스','충청북도','호수식당','청주점','한식','충청북도 청주시 상당구 상당로 1','36.6424','127.4890'),
      ('충남 백제 시티투어','백제 유적과 함께 즐기는 식사 코스','충청남도','백제밥상','공주점','한식','충청남도 공주시 관광단지길 1','36.4556','127.1247'),
      ('전북 미식 시티투어','전통 문화와 함께 즐기는 지역 음식 코스','전북특별자치도','한옥식당','전주점','한식','전북특별자치도 전주시 완산구 한옥마을길 1','35.8150','127.1530'),
      ('전남 바다 시티투어','해안 여행과 함께 즐기는 남도 음식 코스','전라남도','남해밥상','여수점','해산물','전라남도 여수시 오동도로 1','34.7440','127.7670'),
      ('경북 역사 시티투어','역사 유적과 함께 즐기는 식사 코스','경상북도','천년식당','경주점','한식','경상북도 경주시 태종로 1','35.8562','129.2247'),
      ('경남 항구 시티투어','항구 도시 여행과 함께 즐기는 식사 코스','경상남도','항구한상','통영점','해산물','경상남도 통영시 항남동 1','34.8455','128.4370'),
      ('제주 섬 시티투어','섬 여행과 함께 즐기는 지역 음식 코스','제주특별자치도','섬밥상','제주점','향토음식','제주특별자치도 제주시 중앙로 1','33.4996','126.5312'),
    ]
    conn.executemany('''INSERT INTO dfp_409a8935 (header,resultCode,resultMsg,body,items,item,title,description,subDescription,reference,rights,source,spatial,dataStdDt,dataOfferInst,rstrNm,rstrBhfNm,rstrAsstnNm,rstrClNm,rstrRoadAddr,rstrLnbrAddr,rstrPnu,rstrLatPos,rstrLotPos,rstrGidCd,rstrInfoStdDt,numOfRows,pageNo,totalCount) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', [
      ('정상','00','NORMAL_SERVICE','맛집 정보','맛집 목록','맛집 정보', title, description, '', '정보 없음', '정보제공기관', '', spatial, '2026-11-30', '한국문화정보원', name, branch, '', category, address, '', '', lat, lng, '', '2026-11-30', '20', '1', '19')
      for title, description, spatial, name, branch, category, address, lat, lng in rows
    ])
def city_tour_api_rows(limit, offset, keyword):
    if not CITY_TOUR_API_KEY or not CITY_TOUR_API_URL:
        return None
    payload = fetch_json(CITY_TOUR_API_URL, {'serviceKey': CITY_TOUR_API_KEY, 'pageNo': offset // limit + 1, 'numOfRows': limit, 'type': 'json'})
    body = payload.get('response', {}).get('body', payload) if isinstance(payload, dict) else {}
    raw_items = body.get('items', {}).get('item', body.get('items', [])) if isinstance(body, dict) else []
    if isinstance(raw_items, dict): raw_items = [raw_items]
    mapped = []
    for index, item in enumerate(raw_items if isinstance(raw_items, list) else []):
        if not isinstance(item, dict): continue
        row = {key: str(item.get(key) or '') for key in ('title','description','spatial','dataStdDt','dataOfferInst','rstrNm','rstrBhfNm','rstrClNm','rstrRoadAddr','rstrLatPos','rstrLotPos','rstrInfoStdDt')}
        if not row['rstrNm']: continue
        if keyword.strip() and keyword.strip().lower() not in ' '.join(row.values()).lower(): continue
        row['id'] = -(offset + index + 1)
        mapped.append(row)
    total = int(body.get('totalCount') or len(mapped)) if isinstance(body, dict) else len(mapped)
    return {'items': mapped, 'total': total, 'is_example': False}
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
                raise HTTPException(status_code=502, detail='데이터 제공처가 JSON 형식의 응답을 보내지 않았어요. 신청한 활용 서비스와 조회 주소를 확인해 주세요.')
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
            raise HTTPException(status_code=502, detail=f'인증키가 거부되었어요. 활용 신청 승인, 일반 인증키와 인코딩 인증키 구분, 서비스별 권한을 확인해 주세요.{f" 제공처 메시지: {message}" if message else ""}')
        raise HTTPException(status_code=502, detail=f'공공데이터 요청이 실패했어요. 제공처 상태와 요청 주소를 확인해 주세요.{f" 제공처 메시지: {message}" if message else ""}')
    except (urllib.error.URLError, TimeoutError):
        raise HTTPException(status_code=502, detail='공공데이터 제공처에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
    except Exception:
        raise HTTPException(status_code=502, detail='연결한 공공데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
def cached(key: str, loader, seconds=300):
    item = _cache.get(key)
    if item and time.time() - item[0] < seconds:
        return item[1]
    value = loader()
    _cache[key] = (time.time(), value)
    return value
def tour_request(path: str, params: dict):
    if not TOUR_API_KEY:
        raise HTTPException(status_code=503, detail='TourAPI 키가 아직 연결되지 않았어요. 관리자가 TOUR_API_KEY를 설정하면 실시간 관광정보를 보여드려요.')
    data = fetch_json(f'https://apis.data.go.kr/B551011/KorService2/{path}', {**params, 'serviceKey': TOUR_API_KEY, 'MobileOS': 'ETC', 'MobileApp': 'GuseokGuseok', '_type': 'json'})
    if data.get('response', {}).get('header', {}).get('resultCode') not in (None, '0000'):
        raise HTTPException(status_code=502, detail='관광정보 서비스에서 요청을 처리하지 못했어요.')
    return data
def normalize_tour(payload, category='관광지'):
    items = payload.get('response', {}).get('body', {}).get('items', {}).get('item', []) or []
    if isinstance(items, dict): items = [items]
    result = []
    for item in items:
        try:
            lat, lng = float(item.get('mapy')), float(item.get('mapx'))
        except (TypeError, ValueError):
            continue
        title, content_id = (item.get('title') or '').strip(), item.get('contentid')
        if not title or not content_id: continue
        address = (item.get('addr1') or '').strip()
        result.append({'id': f'tour-{content_id}', 'title': title, 'category': category, 'region': address.split(' ')[0] if address else '정보 없음', 'address': address, 'description': (item.get('overview') or item.get('tel') or '상세 정보가 제공되지 않았어요.').strip(), 'lat': lat, 'lng': lng, 'date': item.get('eventstartdate', ''), 'image_url': item.get('firstimage') or item.get('firstimage2') or ''})
    return result
def geocode_address(keyword: str):
    payload = fetch_json('https://nominatim.openstreetmap.org/search', {'q': keyword, 'format': 'jsonv2', 'limit': 7, 'countrycodes': 'kr'})
    return [{'id': f"address-{row.get('place_id')}", 'title': row.get('display_name', keyword).split(',')[0], 'category': '주소', 'region': '주소 검색', 'address': row.get('display_name', ''), 'description': '주소 검색 결과예요.', 'lat': float(row['lat']), 'lng': float(row['lon'])} for row in payload]
def reverse_geocode(lat, lng):
    payload = fetch_json('https://nominatim.openstreetmap.org/reverse', {'lat': f'{lat:.6f}', 'lon': f'{lng:.6f}', 'format': 'jsonv2', 'zoom': 18})
    details, address = payload.get('address') or {}, (payload.get('display_name') or '').strip()
    name = (payload.get('name') or details.get('tourism') or details.get('amenity') or details.get('building') or details.get('road') or '선택한 지도 위치').strip()
    return {'id': f'map-{lat:.6f}-{lng:.6f}', 'title': name, 'category': '주소', 'region': details.get('state') or details.get('city') or '지도 위치', 'address': address, 'description': '지도에서 선택한 위치예요.', 'lat': lat, 'lng': lng}
def to_grid(lat, lon):
    import math
    re, grid, slat1, slat2, olon, olat, xo, yo = 6371.00877, 5.0, math.radians(30), math.radians(60), math.radians(126), math.radians(38), 43, 136
    sn = math.tan(math.pi*.25+slat2*.5)/math.tan(math.pi*.25+slat1*.5); sn = math.log(math.cos(slat1)/math.cos(slat2))/math.log(sn)
    sf = math.tan(math.pi*.25+slat1*.5)**sn*math.cos(slat1)/sn; ro = math.tan(math.pi*.25+olat*.5)**sn*re*sf/grid
    ra = math.tan(math.pi*.25+math.radians(lat)*.5)**sn*re*sf/grid; theta = (math.radians(lon)-olon)*sn
    return int(ra*math.sin(theta)+xo+.5), int(ro-ra*math.cos(theta)+yo+.5)
def weather(lat, lng):
    if not KMA_API_KEY: raise HTTPException(status_code=503, detail='기상청 단기예보 API 키가 아직 연결되지 않았어요.')
    now = datetime.now(); base_date, base_time = now.strftime('%Y%m%d'), f'{max(2, (now.hour-1)//3*3+2):02d}00'
    nx, ny = to_grid(lat, lng)
    payload = fetch_json('https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst', {'serviceKey': KMA_API_KEY, 'pageNo': 1, 'numOfRows': 100, 'dataType': 'JSON', 'base_date': base_date, 'base_time': base_time, 'nx': nx, 'ny': ny})
    items = payload.get('response', {}).get('body', {}).get('items', {}).get('item', []) or []; values = {item.get('category'): item.get('obsrValue') for item in items}
    return {'temperature': values.get('T1H', '정보 없음'), 'humidity': values.get('REH', '정보 없음'), 'rainfall': values.get('RN1', '정보 없음'), 'wind': values.get('WSD', '정보 없음'), 'as_of': f'{base_date} {base_time}', 'source': '기상청 단기예보'}
def external_rows(url, key, label, params):
    if not key or not url: raise HTTPException(status_code=503, detail=f'{label} API 키와 조회 주소가 아직 연결되지 않았어요.')
    return fetch_json(url, {'serviceKey': key, '_type': 'json', **params})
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
        required = {'users', 'auth_sessions', 'memories', 'favorites', 'user_settings', 'trips', 'trip_memories', 'dfp_409a8935'}
        restaurant_count = conn.execute('SELECT COUNT(*) FROM dfp_409a8935').fetchone()[0] if 'dfp_409a8935' in tables else 0
    return {
        'ok': required.issubset(tables),
        'checks': {
            'storage_ready': required.issubset(tables),
            'authentication_ready': {'users', 'auth_sessions'}.issubset(tables),
            'personal_data_ready': {'memories', 'favorites', 'user_settings', 'trips', 'trip_memories'}.issubset(tables),
            'city_tour_data_ready': restaurant_count > 0,
        },
        'city_tour_restaurant_count': restaurant_count,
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
@app.get('/api/data-sources/status')
def data_source_status():
    sources = [
      ('tour', '관광지·축제 정보', bool(TOUR_API_KEY), True, 'TOUR_API_KEY'),
      ('weather', '여행지 날씨', bool(KMA_API_KEY), True, 'KMA_API_KEY'),
      ('citytour', '시티투어 맛집', bool(CITY_TOUR_API_KEY), bool(CITY_TOUR_API_URL), 'CITY_TOUR_API_KEY · CITY_TOUR_API_URL'),
      ('rail', '기차 이동 정보', bool(KORAIL_API_KEY), bool(KORAIL_API_URL), 'KORAIL_API_KEY · KORAIL_API_URL'),
      ('bus', '고속·시외버스 이동 정보', bool(BUS_API_KEY), bool(BUS_API_URL), 'BUS_API_KEY · BUS_API_URL'),
      ('ferry', '여객선 운항 정보', bool(FERRY_API_KEY), bool(FERRY_API_URL), 'FERRY_API_KEY · FERRY_API_URL'),
      ('tide', '물때·해양 정보', bool(TIDE_API_KEY), bool(TIDE_API_URL), 'TIDE_API_KEY · TIDE_API_URL'),
      ('facilities', '주변 편의시설', bool(FACILITY_API_KEY), bool(FACILITY_API_URL), 'FACILITY_API_KEY · FACILITY_API_URL'),
    ]
    items = []
    for source_id, name, key_ready, url_ready, required in sources:
        if source_id == 'citytour' and not (key_ready and url_ready):
            status, message = 'example', '인증 연결 전에는 준비된 예시 맛집 정보를 표시하고 있어요.'
        elif key_ready and url_ready:
            status, message = 'ready', '연결 정보가 준비되었어요. 조회 중 오류가 나면 제공처의 서비스 승인과 키 형식을 확인해 주세요.'
        elif not key_ready and not url_ready:
            status, message = 'missing', f'실행 환경에 {required} 연결 정보가 없어요.'
        elif not key_ready:
            status, message = 'missing', '조회 주소는 있지만 인증키가 실행 환경에 전달되지 않았어요.'
        else:
            status, message = 'missing', '인증키는 있지만 조회 주소가 실행 환경에 전달되지 않았어요.'
        items.append({'id': source_id, 'name': name, 'status': status, 'key_ready': key_ready, 'url_ready': url_ready, 'message': message, 'required': required})
    return {'items': items}
@app.get('/api/data-sources')
def data_sources(): return [
 {'id':'tour','name':'관광지·축제 정보','description':'여행지와 축제를 지도에서 찾아보는 정보','connected':bool(TOUR_API_KEY)},
 {'id':'weather','name':'여행지 날씨','description':'선택한 지역의 현재 날씨 정보','connected':bool(KMA_API_KEY)},
 {'id':'citytour','name':'한국문화정보원 시티투어 맛집 정보','description':'디지털융합플랫폼에서 제공하는 시티투어 코스와 함께하는 맛집 정보','connected':bool(CITY_TOUR_API_KEY and CITY_TOUR_API_URL)},
 {'id':'rail','name':'기차 이동 정보','description':'여행 이동을 위한 기차 정보','connected':bool(KORAIL_API_KEY and KORAIL_API_URL)},
 {'id':'bus','name':'고속·시외버스 이동 정보','description':'여행 이동을 위한 버스 정보','connected':bool(BUS_API_KEY and BUS_API_URL)},
 {'id':'ferry','name':'여객선 운항 정보','description':'섬 여행을 위한 여객선 정보','connected':bool(FERRY_API_KEY and FERRY_API_URL)},
 {'id':'tide','name':'물때·해양 정보','description':'해안 여행을 위한 물때와 해양 정보','connected':bool(TIDE_API_KEY and TIDE_API_URL)},
 {'id':'facilities','name':'주변 편의시설','description':'여행지 주변의 편의시설 정보','connected':bool(FACILITY_API_KEY and FACILITY_API_URL)}]
@app.get('/api/city-tour-restaurants')
def city_tour_restaurants(limit:int=Query(default=6,ge=1,le=20),offset:int=Query(default=0,ge=0),keyword:str=Query(default='',max_length=100)):
    live = cached(f'citytour:{limit}:{offset}:{keyword}', lambda: city_tour_api_rows(limit, offset, keyword), 300) if CITY_TOUR_API_KEY and CITY_TOUR_API_URL else None
    if live is not None:
        return live
    term = f'%{keyword.strip()}%'
    with get_db() as conn:
        if keyword.strip():
            where = 'WHERE rstrNm LIKE ? OR rstrBhfNm LIKE ? OR rstrClNm LIKE ? OR spatial LIKE ? OR title LIKE ?'
            params = (term,term,term,term,term)
            total = conn.execute(f'SELECT COUNT(*) FROM dfp_409a8935 {where}', params).fetchone()[0]
            rows = conn.execute(f'''SELECT id,title,description,spatial,dataStdDt,dataOfferInst,rstrNm,rstrBhfNm,rstrClNm,rstrRoadAddr,rstrLatPos,rstrLotPos,rstrInfoStdDt FROM dfp_409a8935 {where} ORDER BY id LIMIT ? OFFSET ?''', (*params,limit,offset)).fetchall()
        else:
            total = conn.execute('SELECT COUNT(*) FROM dfp_409a8935').fetchone()[0]
            rows = conn.execute('''SELECT id,title,description,spatial,dataStdDt,dataOfferInst,rstrNm,rstrBhfNm,rstrClNm,rstrRoadAddr,rstrLatPos,rstrLotPos,rstrInfoStdDt FROM dfp_409a8935 ORDER BY id LIMIT ? OFFSET ?''', (limit,offset)).fetchall()
    return {'items':[dict(row) for row in rows], 'total':total, 'is_example':True}
@app.get('/api/tour/search')
def search_tour(keyword:str=Query(min_length=1,max_length=100),kind:str=Query(default='place',pattern='^(place|festival|all)$')):
    category='축제' if kind=='festival' else '관광지'
    params={'keyword':keyword.strip(),'numOfRows':30,'pageNo':1}
    if kind=='festival': params['contentTypeId']='15'
    return cached(f'tour:{keyword}:{kind}',lambda:normalize_tour(tour_request('searchKeyword2',params),category))
@app.get('/api/tour/festivals')
def festivals(): return cached('festivals', lambda:normalize_tour(tour_request('searchFestival2', {'eventStartDate':date.today().strftime('%Y%m%d'),'numOfRows':50,'pageNo':1}),'축제'), 900)
@app.get('/api/tour/details')
def tour_details(content_id:str=Query(min_length=1,max_length=40)):
    def load_detail():
        common = tour_request('detailCommon2', {'contentId': content_id, 'defaultYN':'Y', 'overviewYN':'Y', 'firstImageYN':'Y', 'addrinfoYN':'Y'})
        intro = tour_request('detailIntro2', {'contentId': content_id, 'numOfRows':1, 'pageNo':1})
        common_item = common.get('response', {}).get('body', {}).get('items', {}).get('item', []) or []
        intro_item = intro.get('response', {}).get('body', {}).get('items', {}).get('item', []) or []
        if isinstance(common_item, list): common_item = common_item[0] if common_item else {}
        if isinstance(intro_item, list): intro_item = intro_item[0] if intro_item else {}
        return {
          'title': str(common_item.get('title') or ''), 'address': str(common_item.get('addr1') or ''),
          'phone': str(common_item.get('tel') or '정보 없음'), 'overview': str(common_item.get('overview') or '정보 없음'),
          'homepage': str(common_item.get('homepage') or ''), 'image_url': str(common_item.get('firstimage') or common_item.get('firstimage2') or ''),
          'use_time': str(intro_item.get('usetime') or intro_item.get('usetimeculture') or intro_item.get('usetimefestival') or '정보 없음'),
          'rest_date': str(intro_item.get('restdate') or intro_item.get('restdateculture') or '정보 없음'),
          'fee': str(intro_item.get('usefee') or intro_item.get('usefeeleports') or '정보 없음'),
          'parking': str(intro_item.get('parking') or intro_item.get('parkingculture') or '정보 없음')
        }
    return cached(f'tour-detail:{content_id}', load_detail, 900)
@app.get('/api/tour/regional')
def regional(region:str=Query(min_length=1,max_length=50),kind:str=Query(pattern='^(trail|food)$')):
    keyword=f'{region} {"둘레길" if kind == "trail" else "맛집"}'
    return cached(f'regional:{keyword}',lambda:normalize_tour(tour_request('searchKeyword2',{'keyword':keyword,'numOfRows':12,'pageNo':1}),'둘레길' if kind=='trail' else '맛집'),900)
@app.get('/api/weather')
def get_weather(lat:float=Query(ge=33,le=39),lng:float=Query(ge=124,le=132)): return cached(f'weather:{lat:.2f}:{lng:.2f}',lambda:weather(lat,lng),600)
@app.get('/api/marine/ferry')
def ferry(port:str=Query(min_length=1,max_length=80)): return external_rows(FERRY_API_URL,FERRY_API_KEY,'여객선 운항',{'portName':port})
@app.get('/api/marine/tide')
def tide(station:str=Query(min_length=1,max_length=80)): return external_rows(TIDE_API_URL,TIDE_API_KEY,'물때·해양 정보',{'stationName':station})
@app.get('/api/places/address')
def address_search(keyword:str=Query(min_length=2,max_length=100)): return geocode_address(keyword)
@app.get('/api/places/reverse')
def reverse_address(lat:float=Query(ge=33,le=39),lng:float=Query(ge=124,le=132)): return reverse_geocode(lat,lng)
@app.get('/api/facilities/search')
def search_facilities(keyword:str=Query(min_length=1,max_length=100),category:str=Query(max_length=50)):
    data=external_rows(FACILITY_API_URL,FACILITY_API_KEY,'주변 편의시설',{'keyword':keyword.strip(),'category':category}); body=data.get('response',{}).get('body',data) if isinstance(data,dict) else {}; items=body.get('items',{}).get('item',[]) if isinstance(body,dict) else []
    if isinstance(items,dict): items=[items]
    return [{'name':str(i.get('name') or i.get('faclNm') or i.get('title') or '').strip(),'category':str(i.get('category') or i.get('type') or category or '편의시설'),'address':str(i.get('address') or i.get('addr') or i.get('addr1') or ''),'phone':str(i.get('phone') or i.get('tel') or ''),'distance':str(i.get('distance') or '')} for i in items if isinstance(i,dict) and str(i.get('name') or i.get('faclNm') or i.get('title') or '').strip()]
@app.get('/api/transport/search')
def transport_search(mode:str=Query(pattern='^(rail|bus)$'),departure:str=Query(min_length=1,max_length=80),arrival:str=Query(min_length=1,max_length=80),travel_date:str=Query(min_length=8,max_length=8)):
    key,url,label=(KORAIL_API_KEY,KORAIL_API_URL,'코레일 시간표') if mode=='rail' else (BUS_API_KEY,BUS_API_URL,'버스 시간표'); data=external_rows(url,key,label,{'departure':departure,'arrival':arrival,'date':travel_date}); body=data.get('response',{}).get('body',data); items=body.get('items',{}).get('item',[]) if isinstance(body,dict) else []
    if isinstance(items,dict): items=[items]
    return [{'name':str(i.get('trainno') or i.get('routeno') or i.get('name') or i.get('routeNm')),'depart':str(i.get('depplandtime') or i.get('starttime') or ''),'arrive':str(i.get('arrplandtime') or i.get('endtime') or ''),'mode':mode} for i in items if i.get('trainno') or i.get('routeno') or i.get('name') or i.get('routeNm')]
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
