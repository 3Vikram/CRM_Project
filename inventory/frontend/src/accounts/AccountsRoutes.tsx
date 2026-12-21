import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AccountsTopBar } from '@/accounts/components/accounts-topbar'
import { AccountsSidebar } from '@/accounts/components/accounts-sidebar'
import { ToasterProvider } from '@/accounts/components/toaster'
import { AccountingProvider } from '@/accounts/components/accounting-context'
import { AuthProvider } from '@/accounts/components/auth-provider'
import { AccountingQueryProvider } from '@/accounts/components/query-provider'
import { RequireAuth } from '@/accounts/components/require-auth'
import LoginPage from '@/accounts/pages/LoginPage'
import './accounts.css'

const DashboardPage = lazy(() => import('@/accounts/pages/DashboardPage'))
const SaleInvoicePage = lazy(() => import('@/accounts/pages/SaleInvoicePage'))
const SaleInvoicesPage = lazy(() => import('@/accounts/pages/SaleInvoicesPage'))
const ReceiptsPage = lazy(() => import('@/accounts/pages/ReceiptsPage'))
const CreditNotesPage = lazy(() => import('@/accounts/pages/CreditNotesPage'))
const PurchaseInvoicePage = lazy(() => import('@/accounts/pages/PurchaseInvoicePage'))
const JournalRegisterPage = lazy(() => import('@/accounts/pages/JournalRegisterPage'))
const BankPaymentsPage = lazy(() => import('@/accounts/pages/BankPaymentsPage'))
const BankReconciliationPage = lazy(() => import('@/accounts/pages/BankReconciliationPage'))
const LedgerPage = lazy(() => import('@/accounts/pages/LedgerPage'))
const ProfitLossPage = lazy(() => import('@/accounts/pages/ProfitLossPage'))
const BalanceSheetPage = lazy(() => import('@/accounts/pages/BalanceSheetPage'))
const BulkInvoicePage = lazy(() => import('@/accounts/pages/BulkInvoicePage'))
const BuyersPage = lazy(() => import('@/accounts/pages/BuyersPage'))
const ReportsPage = lazy(() => import('@/accounts/pages/ReportsPage'))
const GstSummaryPage = lazy(() => import('@/accounts/pages/GstSummaryPage'))
const ChartOfAccountsPage = lazy(() => import('@/accounts/pages/ChartOfAccountsPage'))
const PeriodsPage = lazy(() => import('@/accounts/pages/PeriodsPage'))
const ActivityPage = lazy(() => import('@/accounts/pages/ActivityPage'))

function Layout({ children }: { children: React.ReactNode }) {
  const [navOpen, setNavOpen] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => setNavOpen(false), [pathname]) // drawer closes on navigation
  return (
    <RequireAuth>
      <AccountingQueryProvider>
        <AccountingProvider>
          <ToasterProvider>
            <div className="accounts-root flex">
              <AccountsSidebar open={navOpen} onClose={() => setNavOpen(false)} />
              <div className="accounts-main flex-1 lg:ml-56 min-w-0">
                <AccountsTopBar onMenu={() => setNavOpen(true)} />
                <main className="mt-16 p-4 sm:p-6 lg:p-8"><Suspense fallback={<div className="text-sm text-gray-400">Loading…</div>}>{children}</Suspense></main>
              </div>
            </div>
          </ToasterProvider>
        </AccountingProvider>
      </AccountingQueryProvider>
    </RequireAuth>
  )
}

const pages: [string, React.ReactNode][] = [
  ['/accounts', <DashboardPage />],
  ['/accounts/sale-invoice', <SaleInvoicePage />],
  ['/accounts/sale-invoices', <SaleInvoicesPage />],
  ['/accounts/receipts', <ReceiptsPage />],
  ['/accounts/credit-notes', <CreditNotesPage />],
  ['/accounts/bulk-invoice', <BulkInvoicePage />],
  ['/accounts/buyers', <BuyersPage />],
  ['/accounts/purchase-invoice', <PurchaseInvoicePage />],
  ['/accounts/journal-register', <JournalRegisterPage />],
  ['/accounts/bank-payments', <BankPaymentsPage />],
  ['/accounts/bank-reconciliation', <BankReconciliationPage />],
  ['/accounts/ledger', <LedgerPage />],
  ['/accounts/profit-loss', <ProfitLossPage />],
  ['/accounts/balance-sheet', <BalanceSheetPage />],
  ['/accounts/reports', <ReportsPage />],
  ['/accounts/gst', <GstSummaryPage />],
  ['/accounts/chart-of-accounts', <ChartOfAccountsPage />],
  ['/accounts/periods', <PeriodsPage />],
  ['/accounts/activity', <ActivityPage />],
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
