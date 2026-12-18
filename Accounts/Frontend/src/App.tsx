import { Navigate, Route, Routes } from 'react-router-dom'
import AccountsLoginPage from './pages/AccountsLoginPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/accounts" replace />} />
      <Route path="/accounts" element={<AccountsLoginPage />} />
      <Route path="/accounts/login" element={<AccountsLoginPage />} />
      <Route path="*" element={<Navigate to="/accounts" replace />} />
    </Routes>
  )
}
