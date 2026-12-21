const TOKEN_KEY = 'guseok-session-token'
export const getSessionToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || '' } catch { return '' } }
export const setSessionToken = (token: string) => { try { sessionStorage.setItem(TOKEN_KEY, token) } catch {} }
export const clearSessionToken = () => { try { sessionStorage.removeItem(TOKEN_KEY) } catch {} }

let unauthorizedHandler: (() => void) | null = null
export const setUnauthorizedHandler = (handler: (() => void) | null) => { unauthorizedHandler = handler }

export const api = (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers)
  const token = getSessionToken()
  if (token) headers.set('X-User-Id', token)
  return fetch(import.meta.env.BASE_URL + 'api/' + path.replace(/^\/+/, ''), { ...init, headers })
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await api(path, init)
  } catch {
    throw new Error('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401) {
      const normalized = path.replace(/^\/+/, '')
      clearSessionToken()
      if (!normalized.startsWith('auth/') && unauthorizedHandler) unauthorizedHandler()
    }
    const rawDetail = data && typeof data === 'object' && 'detail' in data ? data.detail : null
    const detail = typeof rawDetail === 'string' ? rawDetail : Array.isArray(rawDetail) ? rawDetail.map((item) => item && typeof item === 'object' && 'msg' in item ? String(item.msg) : JSON.stringify(item)).join(' · ') : rawDetail == null ? `요청에 실패했어요 (${response.status}).` : JSON.stringify(rawDetail)
    throw new Error(detail)
  }
  return data as T
}
