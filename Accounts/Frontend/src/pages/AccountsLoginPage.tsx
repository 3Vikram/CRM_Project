import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function AccountsLoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isPasswordVisible, setIsPasswordVisible] = useState(false)
  const [message, setMessage] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('Accounts sign-in will be enabled when backend integration is added.')
  }

  return (
    <main className="accounts-login">
      <section className="accounts-login__card">
        <header className="accounts-login__header">
          <img
            src="/synov-logo.png"
            alt="Synov IT Services"
            className="accounts-login__logo"
          />
          <div className="accounts-login__brand">SYNOV IT SERVICES</div>
          <h1>Accounts sign in</h1>
        </header>

        <form className="accounts-login__form" onSubmit={handleSubmit}>
          <div className="accounts-login__field">
            <label htmlFor="accounts-email">Email</label>
            <input
              id="accounts-email"
              name="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="accounts-login__field">
            <label htmlFor="accounts-password">Password</label>
            <div className="accounts-login__password">
              <input
                id="accounts-password"
                name="password"
                type={isPasswordVisible ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
                aria-pressed={isPasswordVisible}
                onClick={() => setIsPasswordVisible((visible) => !visible)}
              >
                {isPasswordVisible
                  ? <EyeOff aria-hidden="true" size={18} />
                  : <Eye aria-hidden="true" size={18} />}
              </button>
            </div>
          </div>

          {message && <p className="accounts-login__message" role="status">{message}</p>}

          <button className="accounts-login__submit" type="submit">
            Sign in
          </button>
        </form>
      </section>
    </main>
  )
}
