// HTTP 응답/오류 공통 헬퍼 (Cloudflare Pages Functions)
// FastAPI의 HTTPException 응답 형식({ "detail": ... })을 그대로 따른다.

export class HttpError extends Error {
  constructor(status, detail, headers = {}) {
    super(typeof detail === 'string' ? detail : 'request error');
    this.status = status;
    this.detail = detail;
    this.headers = headers;
  }
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

export function errorResponse(err) {
  if (err instanceof HttpError) {
    return json({ detail: err.detail }, err.status, err.headers);
  }
  console.error('Unhandled error:', err && err.stack ? err.stack : err);
  return json({ detail: '서버 오류가 발생했어요. 잠시 후 다시 시도해 주세요.' }, 500);
}

export function queryError(name, msg, type = 'value_error') {
  return new HttpError(422, [{ loc: ['query', name], msg, type }]);
}

export function pathError(name, msg, type = 'value_error') {
  return new HttpError(422, [{ loc: ['path', name], msg, type }]);
}

export function bodyError(name, msg, type = 'value_error') {
  return new HttpError(422, [{ loc: name === null ? ['body'] : ['body', name], msg, type }]);
}

export async function readJsonBody(request) {
  let text;
  try {
    text = await request.text();
  } catch {
    throw new HttpError(400, '요청 본문을 읽지 못했어요.');
  }
  if (!text || !text.trim()) {
    throw new HttpError(422, [{ loc: ['body'], msg: 'Field required', type: 'missing' }]);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(422, [{ loc: ['body', 0], msg: 'JSON decode error', type: 'json_invalid' }]);
  }
}
