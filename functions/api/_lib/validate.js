// 입력 검증 (backend/main.py 의 pydantic 모델 + clean_* / validate_* 함수와 동일한 규칙/메시지)
import { HttpError, bodyError, queryError, pathError } from './http.js';

export const EMOTIONS = ['행복', '설렘', '힐링', '감동', '즐거움', '아쉬움', '다시 가고 싶은 곳'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Python 의 len() 과 같게 코드 포인트 수로 센다.
export const charLen = (text) => [...String(text)].length;

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

// ---------------------------------------------------------------------------
// 본문 필드 파싱 (pydantic 의 타입 강제/누락 검사 → 422)
// ---------------------------------------------------------------------------

function rawField(body, name, { required, def, nullableFalse = true }) {
  if (!Object.prototype.hasOwnProperty.call(body, name)) {
    if (required) throw bodyError(name, 'Field required', 'missing');
    return { present: false, value: def };
  }
  const value = body[name];
  if (value === null && nullableFalse) {
    throw bodyError(name, 'Input should be a valid value', 'none_forbidden');
  }
  return { present: true, value };
}

export function stringField(body, name, { required = false, def = '' } = {}) {
  const { present, value } = rawField(body, name, { required, def });
  if (!present) return def;
  if (typeof value !== 'string') throw bodyError(name, 'Input should be a valid string', 'string_type');
  return value;
}

function parseNumber(value, name, integer) {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return value;
    if (integer && !Number.isInteger(value)) throw bodyError(name, 'Input should be a valid integer', 'int_from_float');
    return value;
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (text === '') throw bodyError(name, integer ? 'Input should be a valid integer' : 'Input should be a valid number', integer ? 'int_parsing' : 'float_parsing');
    const num = Number(text);
    if (!Number.isFinite(num)) {
      // pydantic 은 inf/nan 문자열도 float 로 받아들인 뒤 범위 검증에서 실패시킨다.
      if (/^[+-]?(inf|infinity|nan)$/i.test(text)) return Number.NaN;
      throw bodyError(name, integer ? 'Input should be a valid integer' : 'Input should be a valid number', integer ? 'int_parsing' : 'float_parsing');
    }
    if (integer && !Number.isInteger(num)) throw bodyError(name, 'Input should be a valid integer', 'int_parsing');
    return num;
  }
  throw bodyError(name, integer ? 'Input should be a valid integer' : 'Input should be a valid number', integer ? 'int_type' : 'float_type');
}

export function floatField(body, name, { required = false, def = 0 } = {}) {
  const { present, value } = rawField(body, name, { required, def });
  if (!present) return def;
  if (typeof value === 'boolean') throw bodyError(name, 'Input should be a valid number', 'float_type');
  return parseNumber(value, name, false);
}

export function intField(body, name, { required = false, def = 0 } = {}) {
  const { present, value } = rawField(body, name, { required, def });
  if (!present) return def;
  if (typeof value === 'boolean') throw bodyError(name, 'Input should be a valid integer', 'int_type');
  return parseNumber(value, name, true);
}

export function boolField(body, name, { required = false, def = false } = {}) {
  const { present, value } = rawField(body, name, { required, def });
  if (!present) return def;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 0) return false;
    if (value === 1) return true;
    throw bodyError(name, 'Input should be a valid boolean', 'bool_parsing');
  }
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'y', 'on', 't'].includes(lower)) return true;
    if (['false', '0', 'no', 'n', 'off', 'f'].includes(lower)) return false;
    throw bodyError(name, 'Input should be a valid boolean', 'bool_parsing');
  }
  throw bodyError(name, 'Input should be a valid boolean', 'bool_type');
}

export function intListField(body, name, { def = [] } = {}) {
  const { present, value } = rawField(body, name, { required: false, def });
  if (!present) return def;
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (typeof item === 'boolean') throw bodyError(name, 'Input should be a valid integer', 'int_type');
      return parseNumber(item, name, true);
    });
  }
  // pydantic v2 는 list 필드에 단일 값(문자열 등)이 오면 422 로 거절한다.
  throw bodyError(name, 'Input should be a valid list', 'list_type');
}

export function parseAuthBody(body) {
  if (!isPlainObject(body)) throw bodyError(null, 'Input should be a valid dictionary', 'dict_type');
  return {
    name: stringField(body, 'name', { required: false, def: '' }),
    email: stringField(body, 'email', { required: true }),
    password: stringField(body, 'password', { required: true }),
  };
}

export function parseMemoryBody(body) {
  if (!isPlainObject(body)) throw bodyError(null, 'Input should be a valid dictionary', 'dict_type');
  return {
    place_name: stringField(body, 'place_name', { required: true }),
    address: stringField(body, 'address', { def: '' }),
    visit_date: stringField(body, 'visit_date', { required: true }),
    note: stringField(body, 'note', { def: '' }),
    emotion: stringField(body, 'emotion', { required: true }),
    image_url: stringField(body, 'image_url', { def: '' }),
    lat: floatField(body, 'lat', { required: true }),
    lng: floatField(body, 'lng', { required: true }),
    memory_title: stringField(body, 'memory_title', { def: '' }),
    place_category: stringField(body, 'place_category', { def: '여행지' }),
    companion: stringField(body, 'companion', { def: '' }),
    rating: intField(body, 'rating', { def: 0 }),
    is_private: boolField(body, 'is_private', { def: true }),
  };
}

export function parseFavoriteBody(body) {
  if (!isPlainObject(body)) throw bodyError(null, 'Input should be a valid dictionary', 'dict_type');
  return {
    title: stringField(body, 'title', { required: true }),
    category: stringField(body, 'category', { required: true }),
    region: stringField(body, 'region', { required: true }),
    description: stringField(body, 'description', { def: '' }),
    lat: floatField(body, 'lat', { required: true }),
    lng: floatField(body, 'lng', { required: true }),
  };
}

export function parseSettingsBody(body) {
  if (!isPlainObject(body)) throw bodyError(null, 'Input should be a valid dictionary', 'dict_type');
  return {
    theme: stringField(body, 'theme', { def: 'sand' }),
    font_scale: stringField(body, 'font_scale', { def: 'normal' }),
    background: stringField(body, 'background', { def: 'paper' }),
    sidebar_style: stringField(body, 'sidebar_style', { def: 'glass' }),
    density: stringField(body, 'density', { def: 'airy' }),
    card_style: stringField(body, 'card_style', { def: 'rounded' }),
  };
}

export function parseTripBody(body) {
  if (!isPlainObject(body)) throw bodyError(null, 'Input should be a valid dictionary', 'dict_type');
  return {
    title: stringField(body, 'title', { required: true }),
    start_date: stringField(body, 'start_date', { required: true }),
    end_date: stringField(body, 'end_date', { required: true }),
    note: stringField(body, 'note', { def: '' }),
    memory_ids: intListField(body, 'memory_ids', { def: [] }),
  };
}

// ---------------------------------------------------------------------------
// 의미 검증 (backend/main.py 의 clean_* / validate_* 와 동일)
// ---------------------------------------------------------------------------

export function cleanText(value, label, maxLength, required = false) {
  const text = (value == null ? '' : String(value)).trim();
  if (required && !text) throw new HttpError(400, `${label}을(를) 입력해 주세요.`);
  if (charLen(text) > maxLength) throw new HttpError(400, `${label}은(는) ${maxLength}자 이하로 입력해 주세요.`);
  return text;
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  // 연도 0~99 는 Date.UTC 가 1900 을 더하므로 setUTCFullYear 로 보정
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function cleanDate(value, label) {
  const text = (value == null ? '' : String(value)).trim();
  if (!isValidDate(text)) throw new HttpError(400, `${label}은 YYYY-MM-DD 형식의 올바른 날짜로 입력해 주세요.`);
  return text;
}

const formatNumber = (value) => {
  // Python 의 f"{value:g}" 와 같은 정수 표기 (-90, 90, -180, 180)
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toPrecision(6)));
};

export function cleanCoordinate(value, label, minimum, maximum) {
  if (value === null || value === undefined || typeof value !== 'number' || Number.isNaN(value) || !Number.isFinite(value)) {
    throw new HttpError(400, `${label} 좌표를 확인해 주세요.`);
  }
  if (value < minimum || value > maximum) {
    throw new HttpError(400, `${label} 좌표는 ${formatNumber(minimum)}부터 ${formatNumber(maximum)} 사이여야 해요.`);
  }
  return Number(value);
}

export function cleanImageUrl(value) {
  const url = (value == null ? '' : String(value)).trim();
  if (!url) return '';
  if (charLen(url) > 2048) throw new HttpError(400, '대표 이미지 URL은 2048자 이하로 입력해 주세요.');
  if (/\s/.test(url)) throw new HttpError(400, '대표 이미지 URL에 공백이 들어갈 수 없어요.');
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):(.*)$/s.exec(url);
  if (!match) throw new HttpError(400, '대표 이미지 URL을 확인해 주세요.');
  const scheme = match[1].toLowerCase();
  let rest = match[2];
  if (rest.startsWith('//')) rest = rest.slice(2);
  const authority = rest.split(/[/?#]/, 1)[0];
  const netloc = authority.includes('@') ? authority.slice(authority.lastIndexOf('@') + 1) : authority;
  const host = netloc.startsWith('[') ? netloc.slice(1, netloc.indexOf(']') === -1 ? undefined : netloc.indexOf(']')) : netloc.split(':', 1)[0];
  if ((scheme !== 'http' && scheme !== 'https') || !host) {
    throw new HttpError(400, '대표 이미지 URL은 http:// 또는 https:// 주소만 사용할 수 있어요.');
  }
  return url;
}

export function cleanUniqueIds(values, limit = 200) {
  const seen = new Set();
  const result = [];
  for (const value of values || []) {
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      throw new HttpError(400, '연결할 추억 번호를 확인해 주세요.');
    }
    if (!seen.has(value)) {
      seen.add(value);
      result.push(value);
    }
  }
  if (result.length > limit) {
    throw new HttpError(400, `한 일정에는 추억을 ${limit}개까지 연결할 수 있어요.`);
  }
  return result;
}

export function validateMemory(item) {
  const place_name = cleanText(item.place_name, '장소명', 120, true);
  const address = cleanText(item.address, '주소', 300);
  const visit_date = cleanDate(item.visit_date, '방문일');
  const note = cleanText(item.note, '메모', 2000);
  const emotion = cleanText(item.emotion, '감정', 30, true);
  if (!EMOTIONS.includes(emotion)) {
    throw new HttpError(400, '오늘의 감정은 목록에 있는 값으로 선택해 주세요.');
  }
  const image_url = cleanImageUrl(item.image_url);
  const lat = cleanCoordinate(item.lat, '위도', -90, 90);
  const lng = cleanCoordinate(item.lng, '경도', -180, 180);
  const memory_title = cleanText(item.memory_title, '추억 제목', 120);
  const place_category = cleanText(item.place_category, '장소 분류', 30) || '여행지';
  const companion = cleanText(item.companion, '함께한 사람', 50);
  const rating = item.rating;
  if (rating < 0 || rating > 5) {
    throw new HttpError(400, '만족도는 0점부터 5점까지 선택할 수 있어요.');
  }
  return {
    place_name, address, visit_date, note, emotion, image_url, lat, lng,
    memory_title, place_category, companion, rating, is_private: item.is_private ? 1 : 0,
  };
}

export function validateFavorite(item) {
  const title = cleanText(item.title, '장소명', 200, true);
  const category = cleanText(item.category, '분류', 50, true);
  const region = cleanText(item.region, '지역', 60, true);
  const description = cleanText(item.description, '설명', 1000);
  const lat = cleanCoordinate(item.lat, '위도', -90, 90);
  const lng = cleanCoordinate(item.lng, '경도', -180, 180);
  return { title, category, region, description, lat, lng };
}

export function validateTrip(item) {
  const title = cleanText(item.title, '여행 제목', 80, true);
  const start_date = cleanDate(item.start_date, '시작일');
  const end_date = cleanDate(item.end_date, '종료일');
  if (end_date < start_date) {
    throw new HttpError(400, '여행 종료일은 시작일보다 빠를 수 없어요.');
  }
  const note = cleanText(item.note, '여행 후기', 1000);
  const memory_ids = cleanUniqueIds(item.memory_ids);
  return { title, start_date, end_date, note, memory_ids };
}

export function normalizeEmail(value) {
  return String(value == null ? '' : value).trim().toLowerCase();
}

export function isValidEmail(email) {
  return EMAIL_PATTERN.test(email);
}

// FastAPI Query(min_length=..., max_length=...) / Header / path 파라미터 검증
export function queryString(url, name, { minLength = 0, maxLength = Infinity, required = true } = {}) {
  const value = url.searchParams.get(name);
  if (value === null) {
    if (required) throw queryError(name, 'Field required', 'missing');
    return null;
  }
  const length = charLen(value);
  if (length < minLength) throw queryError(name, `String should have at least ${minLength} character${minLength === 1 ? '' : 's'}`, 'string_too_short');
  if (length > maxLength) throw queryError(name, `String should have at most ${maxLength} characters`, 'string_too_long');
  return value;
}

export function queryFloat(url, name, { ge = -Infinity, le = Infinity } = {}) {
  const raw = url.searchParams.get(name);
  if (raw === null) throw queryError(name, 'Field required', 'missing');
  const text = raw.trim();
  const num = Number(text);
  if (text === '' || Number.isNaN(num)) throw queryError(name, 'Input should be a valid number, unable to parse string as a number', 'float_parsing');
  if (num < ge) throw queryError(name, `Input should be greater than or equal to ${ge}`, 'greater_than_equal');
  if (num > le) throw queryError(name, `Input should be less than or equal to ${le}`, 'less_than_equal');
  return num;
}

export function pathInt(value, name) {
  if (typeof value !== 'string' || !/^-?\d+$/.test(value)) {
    throw pathError(name, 'Input should be a valid integer, unable to parse string as an integer', 'int_parsing');
  }
  const num = Number(value);
  if (!Number.isSafeInteger(num)) throw pathError(name, 'Input should be a valid integer', 'int_parsing');
  return num;
}
