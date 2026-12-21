import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  clearAccountsSession,
  getAccountsSession,
  getAccountsSessionToken,
  type AccountsUser,
} from '../lib/accountsAuth'

export default function AccountsHomePage() {
  const navigate = useNavigate()
  const [user, setUser] = useState<AccountsUser | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const token = getAccountsSessionToken()
    if (!token) {
      navigate('/accounts/login', { replace: true })
      return
    }

    let cancelled = false
    void getAccountsSession(token)
      .then((sessionUser) => {
        if (cancelled) return
        if (!sessionUser) {
          clearAccountsSession()
          navigate('/accounts/login', { replace: true })
          return
        }
        setUser(sessionUser)
      })
      .catch((sessionError: unknown) => {
        if (cancelled) return
        setError(sessionError instanceof Error ? sessionError.message : 'Unable to verify Accounts session.')
      })

    return () => {
      cancelled = true
    }
  }, [navigate])

  const handleSignOut = () => {
    clearAccountsSession()
    navigate('/accounts/login', { replace: true })
  }

  if (!user && !error) {
    return <main className="flex min-h-screen items-center justify-center bg-[#F4F6F8] text-sm text-[#5F6B76]">Checking Accounts session...</main>
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F6F8] px-5 py-12">
        <p className="text-sm text-red-700" role="alert">{error}</p>
      </main>
    )
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F6F8] px-5 py-12">
      <section className="w-full max-w-2xl rounded-2xl border border-[#DDE4EA] bg-white p-8 shadow-[0_18px_48px_rgba(6,40,61,0.10)] sm:p-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-[#5F6B76]">SYNOV IT SERVICES</p>
            <h1 className="mt-3 text-2xl font-semibold text-[#06283D]">Accounts home</h1>
            {user ? (
              <p className="mt-2 text-sm text-[#5F6B76]">
                Signed in as {user.name || user.email} ({user.role}).
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="rounded-xl border border-[#D7DEE8] px-4 py-2 text-sm font-medium text-[#06283D] hover:bg-[#F4F6F8]"
          >
            Sign out
          </button>
        </div>
      </section>
    </main>
  )
}
