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
