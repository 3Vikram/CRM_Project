'use client'

import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '@/accounts/lib/auth'

const input = 'h-11 w-full rounded-xl border border-[#DCD7CD] bg-white px-3.5 text-sm shadow-sm outline-none transition hover:border-[#C9C2B5] focus:border-gray-900 focus:ring-2 focus:ring-gray-900/10'
const button = 'h-11 w-full rounded-xl bg-gray-900 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-gray-700 disabled:opacity-50'

export default function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation() as { state?: { from?: string } }
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      await login(email, password)
      navigate(location.state?.from ?? '/accounts', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F5F0] px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-[#E7E2D8] bg-white p-8 shadow-[0_12px_40px_rgba(28,25,23,0.08)]">
        <div>
          <h1 className="text-2xl font-serif font-bold text-gray-900">Accounts sign in</h1>
          <p className="mt-1 text-sm text-gray-600">Sign in to access the accounting books.</p>
        </div>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-500">Email</label>
          <input className={input} type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-500">Password</label>
          <div className="relative">
            <input className={`${input} pr-11`} type={showPassword ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex items-center rounded-xl px-3 text-gray-500 hover:text-gray-900"
            >
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <button className={button} type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  )
}
