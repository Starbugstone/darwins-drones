export type Identity = { id: string; email: string }
export type Session = { user: Identity | null; csrfToken: string }
export type Request = <T>(path: string, method?: 'GET' | 'POST' | 'PUT' | 'DELETE', body?: object) => Promise<T>

export class AccountError extends Error {}

// A garage keeps the session that opened it. Never replay a failed request with a new user's token.
export function client(token?: string): Request {
  return async (path, method = 'GET', body) => {
    const headers = new Headers()
    if (token) headers.set('X-CSRF-Token', token)
    if (method !== 'GET') headers.set('Content-Type', 'application/json')
    const response = await fetch('/api/' + path, {
      method, headers, body: body && JSON.stringify(body), mode: 'same-origin', redirect: 'error',
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(30000),
    })
    const result = await response.json()
    if (!response.ok) throw new AccountError(result.error?.code)
    return result
  }
}
