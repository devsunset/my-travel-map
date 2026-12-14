const TOKEN_KEY = 'guseok-session-token'
export const getSessionToken = () => { try { return sessionStorage.getItem(TOKEN_KEY) || '' } catch { return '' } }
export const setSessionToken = (token: string) => { try { sessionStorage.setItem(TOKEN_KEY, token) } catch {} }
export const clearSessionToken = () => { try { sessionStorage.removeItem(TOKEN_KEY) } catch {} }
export const api = (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers)
  const token = getSessionToken()
  if (token) headers.set('X-User-Id', token)
  return fetch(import.meta.env.BASE_URL + 'api/' + path.replace(/^\/+/, ''), { ...init, headers })
}

export async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await api(path, init)
  const data = response.status === 204 ? null : await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401) clearSessionToken()
    const detail = data && typeof data === 'object' && 'detail' in data ? String(data.detail) : `요청에 실패했어요 (${response.status}).`
    throw new Error(detail)
  }
  return data as T
}
