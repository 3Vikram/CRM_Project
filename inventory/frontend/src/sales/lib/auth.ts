import { clearApiCache } from './apiCache';

export type AuthRole = 'employee' | 'admin';

export interface AuthSessionData {
  token: string;
  user: {
    id: string;
    name: string;
    email: string;
    role: AuthRole;
    employeeType?: string;
    permissions?: EmployeePermissions;
  };
}

export interface PermissionBlock {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export interface EmployeePermissions {
  dashboard: boolean;
  [moduleName: string]: boolean | PermissionBlock;
}

const EMPLOYEE_AUTH_KEY = 'synov_employee_auth';
const ADMIN_AUTH_KEY = 'synov_admin_auth';

export const getStoredAuth = (role?: AuthRole): AuthSessionData | null => {
  if (typeof window === 'undefined') return null;

  const storageKeys = role === 'admin'
    ? [ADMIN_AUTH_KEY]
    : role === 'employee'
      ? [EMPLOYEE_AUTH_KEY]
      : [EMPLOYEE_AUTH_KEY, ADMIN_AUTH_KEY];

  for (const key of storageKeys) {
    const value = window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
    if (!value) continue;

    try {
      const parsed = JSON.parse(value) as AuthSessionData;
      if (parsed?.token && parsed?.user) {
        return parsed;
      }
    } catch {
      // ignore malformed auth payloads
    }
  }

  return null;
};

export const setStoredAuth = (data: AuthSessionData, rememberMe: boolean) => {
  if (typeof window === 'undefined') return;

  // Remove any previous login (admin or employee, in both storages) and cached data,
  // so the account that just signed in is the only active session.
  clearStoredAuth();

  const targetStorage = rememberMe ? window.localStorage : window.sessionStorage;
  targetStorage.setItem(data.user.role === 'admin' ? ADMIN_AUTH_KEY : EMPLOYEE_AUTH_KEY, JSON.stringify(data));
};

export const clearStoredAuth = () => {
  if (typeof window === 'undefined') return;

  window.localStorage.removeItem(EMPLOYEE_AUTH_KEY);
  window.localStorage.removeItem(ADMIN_AUTH_KEY);
  window.sessionStorage.removeItem(EMPLOYEE_AUTH_KEY);
  window.sessionStorage.removeItem(ADMIN_AUTH_KEY);
  clearApiCache();
};

export const isAuthenticated = (role?: AuthRole) => {
  const auth = getStoredAuth();
  if (!auth) return false;
  if (role && auth.user.role !== role) return false;
  return Boolean(auth.token);
};

export async function verifyCrmAdminSession(token: string): Promise<boolean> {
  const response = await fetch('/api/auth/admin-session', {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw new Error('Unable to verify CRM administrator session.');

  const data = await response.json();
  return data.authenticated === true && data.user?.role === 'admin';
}
