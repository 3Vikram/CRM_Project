import { useEffect, useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import {
  getAccountsSession,
  getAccountsSessionToken,
  setAccountsSessionToken,
  signInToAccounts,
} from '../lib/accountsAuth'

export default function AccountsLoginPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    const token = getAccountsSessionToken()
    if (!token) return

    let cancelled = false
    void getAccountsSession(token)
      .then((user) => {
        if (!cancelled && user) navigate('/accounts/home', { replace: true })
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setMessage(error instanceof Error ? error.message : 'Unable to verify Accounts session.')
        }
      })

    return () => {
      cancelled = true
    }
  }, [navigate])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setIsSubmitting(true)
    try {
      const { token } = await signInToAccounts(email, password)
      setAccountsSessionToken(token)
      setPassword('')
      navigate('/accounts/home', { replace: true })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to sign in. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F6F8] px-5 py-12">
      <section className="w-full max-w-md rounded-2xl border border-[#DDE4EA] bg-white p-8 shadow-[0_18px_48px_rgba(6,40,61,0.10)] sm:p-10">
        <header className="mb-8 text-center">
          <img
            src="/synov-logo.png"
            alt="Synov IT Services"
            className="mx-auto mb-4 h-14 w-14 object-contain"
          />
          <div className="mb-5 text-xs font-semibold tracking-[0.2em] text-[#5F6B76]">
            SYNOV IT SERVICES
          </div>
          <h1 className="text-2xl font-semibold text-[#06283D]">Accounts sign in</h1>
        </header>

        <form className="space-y-5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="accounts-email" className="mb-2 block text-sm font-medium text-[#06283D]">
              Email
            </label>
            <input
              id="accounts-email"
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              className="w-full rounded-xl border border-[#D7DEE8] bg-white px-4 py-3 text-sm text-[#06283D] outline-none transition focus:border-[#0B3A53] focus:ring-2 focus:ring-[#0B3A53]/15"
            />
          </div>

          <div>
            <label htmlFor="accounts-password" className="mb-2 block text-sm font-medium text-[#06283D]">
              Password
            </label>
            <div className="relative">
              <input
                id="accounts-password"
                name="password"
                type={isPasswordVisible ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                className="w-full rounded-xl border border-[#D7DEE8] bg-white px-4 py-3 pr-12 text-sm text-[#06283D] outline-none transition focus:border-[#0B3A53] focus:ring-2 focus:ring-[#0B3A53]/15"
              />
              <button
                type="button"
                aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
                aria-pressed={isPasswordVisible}
                onClick={() => setIsPasswordVisible((visible) => !visible)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-[#5F6B76] transition hover:text-[#06283D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0B3A53]"
              >
                {isPasswordVisible
                  ? <EyeOff aria-hidden="true" size={18} />
                  : <Eye aria-hidden="true" size={18} />}
              </button>
            </div>
          </div>

          {message && (
            <p className="rounded-lg bg-[#EEF4F9] px-3 py-2 text-sm text-[#06283D]" role="alert">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded-xl bg-[#06283D] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0B3A53] disabled:opacity-60"
          >
            {isSubmitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  )
}
