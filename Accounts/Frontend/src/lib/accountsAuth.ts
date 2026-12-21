const SESSION_KEY = 'accounts-session-token'

export interface AccountsUser {
  id: string
  name?: string
  email: string
  role: 'admin' | 'employee'
}

function readErrorMessage(data: { error?: string }, fallback: string): string {
  return data.error || fallback
}

export function getAccountsSessionToken(): string | null {
  window.localStorage.removeItem(SESSION_KEY)
  return window.sessionStorage.getItem(SESSION_KEY)
}

export function setAccountsSessionToken(token: string): void {
  window.localStorage.removeItem(SESSION_KEY)
  window.sessionStorage.setItem(SESSION_KEY, token)
}

export function clearAccountsSession(): void {
  window.localStorage.removeItem(SESSION_KEY)
  window.sessionStorage.removeItem(SESSION_KEY)
}

export async function signInToAccounts(
  email: string,
  password: string
): Promise<{ token: string; user: AccountsUser }> {
  const response = await fetch('/api/accounts/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(readErrorMessage(data, 'Unable to sign in. Please try again.'))
  }
  if (typeof data.token !== 'string' || !data.user) {
    throw new Error('Unable to sign in. Please try again.')
  }
  return { token: data.token, user: data.user as AccountsUser }
}

export async function getAccountsSession(token: string): Promise<AccountsUser | null> {
  const response = await fetch('/api/accounts/auth/session', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (response.status === 401) return null
  const data = await response.json()
  if (!response.ok) {
    throw new Error(readErrorMessage(data, 'Unable to verify Accounts session.'))
  }
  return data.authenticated && data.user ? data.user as AccountsUser : null
}
