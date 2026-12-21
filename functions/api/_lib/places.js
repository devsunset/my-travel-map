// 주소 검색 / 역지오코딩 (OpenStreetMap Nominatim) — backend/main.py 의 geocode_address / reverse_geocode 이식
import { HttpError } from './http.js';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const NOMINATIM_HEADERS = {
  'User-Agent': 'GuseokGuseokTravelJournal/1.0 (personal travel journal)',
  Accept: 'application/json',
  'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.5',
};
const NOMINATIM_CACHE_TTL = 300;
const NOMINATIM_MIN_INTERVAL = 1.0;
const NOMINATIM_CACHE_LIMIT = 512;

const nominatimCache = new Map();
let nominatimLastCall = 0;
let nominatimQueue = Promise.resolve();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchJson(url, params) {
  const query = new URLSearchParams(params).toString();
  const target = `${url}${url.includes('?') ? '&' : '?'}${query}`;
  let response;
  try {
    response = await fetch(target, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(12000) });
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new HttpError(502, '주소 검색 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
    throw new HttpError(502, '주소 검색 서비스에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const raw = await response.text();
  if (!response.ok) {
    let message = '';
    try {
      const payload = JSON.parse(raw);
      const header = payload && typeof payload.response === 'object' && payload.response ? payload.response.header || {} : {};
      message = header.resultMsg || payload.message || '';
      if (typeof message !== 'string') message = '';
    } catch {
      message = '';
    }
    if (response.status === 401 || response.status === 403) {
      throw new HttpError(502, `주소 검색 서비스가 요청을 거부했어요.${message ? ` 서비스 메시지: ${message}` : ''}`);
    }
    if (response.status === 429) {
      throw new HttpError(429, '주소 검색 요청이 잠시 몰렸어요. 잠시 후 다시 시도해 주세요.');
    }
    throw new HttpError(502, `주소 검색 서비스 요청이 실패했어요.${message ? ` 서비스 메시지: ${message}` : ''}`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(502, '주소 검색 서비스가 올바른 응답을 보내지 않았어요.');
  }
}

async function nominatimGet(path, params, cacheKey) {
  const now = Date.now();
  const cached = nominatimCache.get(cacheKey);
  if (cached && cached.expires > now) return cached.payload;

  // Nominatim 사용 정책: 최소 1초 간격 (같은 인스턴스 안에서 순차 처리)
  const run = nominatimQueue.then(async () => {
    const current = Date.now();
    const hit = nominatimCache.get(cacheKey);
    if (hit && hit.expires > current) return hit.payload;
    const wait = NOMINATIM_MIN_INTERVAL * 1000 - (current - nominatimLastCall);
    if (wait > 0) await sleep(wait);
    let payload;
    try {
      payload = await fetchJson(`${NOMINATIM_BASE}${path}`, params);
    } finally {
      nominatimLastCall = Date.now();
    }
    nominatimCache.set(cacheKey, { expires: Date.now() + NOMINATIM_CACHE_TTL * 1000, payload });
    if (nominatimCache.size > NOMINATIM_CACHE_LIMIT) {
      const clock = Date.now();
      for (const [key, value] of [...nominatimCache.entries()]) {
        if (value.expires <= clock) nominatimCache.delete(key);
      }
      while (nominatimCache.size > NOMINATIM_CACHE_LIMIT) {
        nominatimCache.delete(nominatimCache.keys().next().value);
      }
    }
    return payload;
  });
  nominatimQueue = run.catch(() => {});
  return run;
}

export async function geocodeAddress(keyword) {
  const query = keyword.trim();
  const params = { q: query, format: 'jsonv2', limit: 7, countrycodes: 'kr', addressdetails: 1, 'accept-language': 'ko' };
  const payload = await nominatimGet('/search', params, `search:${query.toLowerCase()}`);
  if (!Array.isArray(payload)) {
    throw new HttpError(502, '주소 검색 결과를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const results = [];
  for (const row of payload) {
    if (!row || typeof row !== 'object') continue;
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    if (row.lat === undefined || row.lon === undefined || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const display = String(row.display_name || query).trim() || query;
    const firstPart = display.split(',')[0] || query;
    const title = (String(row.name || firstPart || query)).trim();
    results.push({
      id: `address-${row.place_id}`,
      title,
      category: '주소',
      region: '주소 검색',
      address: display,
      description: '주소 검색 결과예요.',
      lat,
      lng,
    });
  }
  return results;
}

export async function reverseGeocode(lat, lng) {
  const params = { lat: lat.toFixed(6), lon: lng.toFixed(6), format: 'jsonv2', zoom: 18, addressdetails: 1, 'accept-language': 'ko' };
  const payload = await nominatimGet('/reverse', params, `reverse:${lat.toFixed(6)}:${lng.toFixed(6)}`);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new HttpError(502, '지도 위치의 주소를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  if (payload.error) throw new HttpError(404, '지도 위치의 주소를 찾지 못했어요.');
  const details = payload.address || {};
  const address = String(payload.display_name || '').trim();
  const name = String(
    payload.name || details.tourism || details.amenity || details.building || details.road || '선택한 지도 위치',
  ).trim();
  return {
    id: `map-${lat.toFixed(6)}-${lng.toFixed(6)}`,
    title: name,
    category: '주소',
    region: details.state || details.city || details.province || '지도 위치',
    address,
    description: '지도에서 선택한 위치예요.',
    lat,
    lng,
  };
}
