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
        if (!cancelled) {
          setError(sessionError instanceof Error ? sessionError.message : 'Unable to verify Accounts session.')
        }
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
    return <main className="accounts-home">Checking Accounts session...</main>
  }

  if (!user) {
    return <main className="accounts-home"><p className="accounts-home__error" role="alert">{error}</p></main>
  }

  return (
    <main className="accounts-home">
      <section className="accounts-home__card">
        <div>
          <div className="accounts-home__brand">SYNOV IT SERVICES</div>
          <h1>Accounts home</h1>
          {user ? <p>Signed in as {user.name || user.email} ({user.role}).</p> : null}
        </div>
        <button type="button" onClick={handleSignOut}>Sign out</button>
      </section>
    </main>
  )
}
