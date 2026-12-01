import { Navigate, Route, Routes } from 'react-router-dom'
import { TopBar } from '@/components/top-bar'
import { AccountsSidebar } from '@/accounts/components/accounts-sidebar'
import { AccountingProvider } from '@/accounts/components/accounting-context'
import { AuthProvider } from '@/accounts/components/auth-provider'
import { AccountingQueryProvider } from '@/accounts/components/query-provider'
import { RequireAuth } from '@/accounts/components/require-auth'
import { useAuth } from '@/accounts/lib/auth'
import LoginPage from '@/accounts/pages/LoginPage'
import DashboardPage from '@/accounts/pages/DashboardPage'
import SaleInvoicePage from '@/accounts/pages/SaleInvoicePage'
import { PurchaseInvoicePage, JournalRegisterPage, BankPaymentsPage, LedgerPage, ProfitLossPage } from '@/accounts/pages/AccountingPages'
import BalanceSheetPage from '@/accounts/pages/BalanceSheetPage'
import ReportsPage from '@/accounts/pages/ReportsPage'
import './accounts.css'

function AccountsTopBar() {
  const { user } = useAuth()
  const initials = user ? user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join('') : 'AC'
  return <TopBar searchPlaceholder="Search invoices, ledger, reports..." userName={user?.name} userRole="Accounts · Finance" userInitials={initials} />
}

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <AccountingQueryProvider>
        <AccountingProvider>
          <div className="accounts-root flex">
            <AccountsSidebar />
            <div className="flex-1 ml-56">
              <AccountsTopBar />
              <main className="mt-16 p-8">{children}</main>
            </div>
          </div>
        </AccountingProvider>
      </AccountingQueryProvider>
    </RequireAuth>
  )
}

const pages: [string, React.ReactNode][] = [
  ['/accounts', <DashboardPage />],
  ['/accounts/sale-invoice', <SaleInvoicePage />],
  ['/accounts/purchase-invoice', <PurchaseInvoicePage />],
  ['/accounts/journal-register', <JournalRegisterPage />],
  ['/accounts/bank-payments', <BankPaymentsPage />],
  ['/accounts/ledger', <LedgerPage />],
  ['/accounts/profit-loss', <ProfitLossPage />],
  ['/accounts/balance-sheet', <BalanceSheetPage />],
  ['/accounts/reports', <ReportsPage />],
]

export function AccountsRoutes() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/accounts/login" element={<LoginPage />} />
        {pages.map(([path, page]) => <Route key={path} path={path} element={<Layout>{page}</Layout>} />)}
        <Route path="/accounts/general-voucher" element={<Navigate to="/accounts/journal-register" replace />} />
        <Route path="*" element={<Navigate to="/accounts" replace />} />
      </Routes>
    </AuthProvider>
  )
}
