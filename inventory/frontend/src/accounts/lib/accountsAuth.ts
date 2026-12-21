const ACCOUNTS_SESSION_KEY = 'accounts-session-token'

export interface AccountsUser {
  id: string
  name?: string
  email: string
  role: 'admin' | 'employee'
}

export interface AccountsEmployee {
  _id: string
  employeeName: string
  email: string
  isActive: boolean
  createdAt?: string
  updatedAt?: string
}

function getErrorMessage(data: { error?: string }, fallback: string): string {
  return data.error || fallback
}

export function getAccountsSessionToken(): string | null {
  if (typeof window === 'undefined') return null
  window.localStorage.removeItem(ACCOUNTS_SESSION_KEY)
  return window.sessionStorage.getItem(ACCOUNTS_SESSION_KEY)
}

export function setAccountsSessionToken(token: string): void {
  window.localStorage.removeItem(ACCOUNTS_SESSION_KEY)
  window.sessionStorage.setItem(ACCOUNTS_SESSION_KEY, token)
}

export function clearAccountsSession(): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(ACCOUNTS_SESSION_KEY)
  window.sessionStorage.removeItem(ACCOUNTS_SESSION_KEY)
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
    throw new Error(getErrorMessage(data, 'Unable to sign in. Please try again.'))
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
    throw new Error(getErrorMessage(data, 'Unable to verify Accounts session.'))
  }
  if (!data.authenticated || !data.user) return null
  return data.user as AccountsUser
}

async function accountsEmployeeRequest<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${token}`)
  if (init.body) headers.set('Content-Type', 'application/json')
  const response = await fetch(`/api/accounts/employees${path}`, { ...init, headers })
  const data = await response.json()
  if (!response.ok) {
    throw new Error(getErrorMessage(data, 'Unable to manage Accounts employees.'))
  }
  return data as T
}

export async function fetchAccountsEmployees(token: string): Promise<AccountsEmployee[]> {
  const data = await accountsEmployeeRequest<{ data?: AccountsEmployee[] }>('', token)
  return data.data || []
}

export async function saveAccountsEmployee(
  token: string,
  employeeId: string | null,
  payload: { employeeName: string; email: string; password?: string }
): Promise<AccountsEmployee> {
  const data = await accountsEmployeeRequest<{ data: AccountsEmployee }>(
    employeeId ? `/${encodeURIComponent(employeeId)}` : '',
    token,
    {
      method: employeeId ? 'PUT' : 'POST',
      body: JSON.stringify(payload),
    }
  )
  return data.data
}

export async function deactivateAccountsEmployee(
  token: string,
  employeeId: string
): Promise<AccountsEmployee> {
  const data = await accountsEmployeeRequest<{ data: AccountsEmployee }>(
    `/${encodeURIComponent(employeeId)}/deactivate`,
    token,
    { method: 'PATCH' }
  )
  return data.data
}
