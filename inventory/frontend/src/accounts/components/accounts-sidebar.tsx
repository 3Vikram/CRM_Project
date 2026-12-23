'use client'

import { Link, useLocation } from 'react-router-dom'
import {
  FileText,
  FileMinus,
  Receipt,
  BookOpen,
  Landmark,
  BookText,
  BarChart3,
  Scale,
  FileBarChart,
  LogOut,
  LayoutDashboard,
  ArrowLeftRight,
  FolderInput,
  Users,
  FileStack,
  HandCoins,
  Percent,
  ListTree,
  CalendarClock,
  History,
} from 'lucide-react'
import { useAccounting } from './accounting-context'
import { useCompanies } from '@/accounts/lib/queries/accounting'
import { useAuth } from '@/accounts/lib/auth'
import synovLogo from '@/sales/assets.png'

// The one nav definition: the sidebar renders it and the top-bar search matches it. Add pages here.
export const sections: { title: string; items: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; exact?: boolean }[] }[] = [
    {
      title: 'Workspace',
      items: [
        { href: '/accounts', label: 'Dashboard', icon: LayoutDashboard, exact: true },
        { href: '/accounts/sale-invoice', label: 'Sale Invoice', icon: FileText },
        { href: '/accounts/sale-invoices', label: 'Sale Invoices', icon: FileStack },
        { href: '/accounts/purchase-invoice', label: 'Purchase Invoice', icon: Receipt },
        { href: '/accounts/journal-register', label: 'Journal Register', icon: BookOpen },
        { href: '/accounts/bank-payments', label: 'Bank Payments', icon: Landmark },
        { href: '/accounts/bank-reconciliation', label: 'Bank Reconciliation', icon: Scale },
        { href: '/accounts/receipts', label: 'Receipts', icon: HandCoins },
        { href: '/accounts/credit-notes', label: 'Credit Notes', icon: FileMinus },
        { href: '/accounts/ledger', label: 'Ledger', icon: BookText },
        { href: '/accounts/profit-loss', label: 'P & L', icon: BarChart3 },
        { href: '/accounts/balance-sheet', label: 'Balance Sheet', icon: Scale },
        { href: '/accounts/reports', label: 'Reports', icon: FileBarChart },
        { href: '/accounts/gst', label: 'GST Summary', icon: Percent },
      ],
    },
    {
      title: 'Bulk Billing',
      items: [
        { href: '/accounts/bulk-invoice', label: 'Bulk Invoices', icon: FolderInput },
        { href: '/accounts/buyers', label: 'Buyers', icon: Users },
      ],
    },
    {
      title: 'Administration',
      items: [
        { href: '/accounts/chart-of-accounts', label: 'Chart of Accounts', icon: ListTree },
        { href: '/accounts/periods', label: 'Books & Periods', icon: CalendarClock },
        { href: '/accounts/activity', label: 'Activity Log', icon: History },
      ],
    },
  ]

export function AccountsSidebar({ open = false, onClose }: { open?: boolean; onClose?: () => void }) {
  const { pathname } = useLocation()
  const { companyId, setCompanyId } = useAccounting()
  const { data: companies } = useCompanies()
  const { user, logout } = useAuth()

  return (
    <>
    {open && <div className="accounts-sidebar fixed inset-0 z-40 bg-gray-950/40 lg:hidden" onClick={onClose} aria-hidden="true" />}
    <div className={`accounts-sidebar fixed left-0 top-0 z-50 flex h-screen w-56 flex-col border-r border-[#E7E3DA] bg-[#F0EEE7] transition-transform lg:translate-x-0 ${open ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>
      {/* Logo Section */}
      <div className="px-4 py-6 border-b border-[#E7E3DA]">
        <Link to="/" className="flex items-center gap-3">
          {/* Crops the logo to its shield; brightness + multiply hide the image's off-white background. */}
          <div className="h-[30px] w-10 shrink-0 overflow-hidden mix-blend-multiply">
            <img src={synovLogo} alt="" className="-ml-3.5 -mt-0.5 w-[66px] max-w-none brightness-105" />
          </div>
          <div>
            <div className="font-serif font-bold text-gray-900">SYNOV</div>
            <div className="whitespace-nowrap text-[11px] uppercase tracking-wider text-gray-500">Accounts · Finance</div>
          </div>
        </Link>
      </div>

      <div className="border-b border-[#E7E3DA] px-4 py-3">
        <label className="block text-[10px] font-semibold uppercase tracking-wider text-gray-500" htmlFor="accounts-company">Company books</label>
        <select id="accounts-company" className="mt-1 w-full rounded-md border border-[#D9D4C8] bg-white px-2 py-1.5 text-xs font-medium text-gray-800" value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
          {companies?.map((company: { id: string; legalName: string }) => <option key={company.id} value={company.id}>{company.legalName}</option>)}
        </select>
      </div>

      {/* Navigation */}
      <div className="flex-1 overflow-y-auto">
        {sections.map((section) => (
          <div key={section.title} className="px-3 pt-6 last:pb-6">
            <div className="text-xs font-semibold text-gray-400 uppercase px-3 mb-4 tracking-wider">
              {section.title}
            </div>
            <nav className="space-y-1">
              {section.items.map((item) => {
                const Icon = item.icon
                const isActive = pathname === item.href || (!('exact' in item && item.exact) && pathname.startsWith(item.href + '/'))
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
                      isActive
                        ? 'bg-white text-gray-900 shadow-sm'
                        : 'text-gray-600 hover:text-gray-900 hover:bg-black/5'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-sm">{item.label}</span>
                  </Link>
                )
              })}
            </nav>
          </div>
        ))}
      </div>

      {/* Signed-in user */}
      <div className="border-t border-[#E7E3DA] p-4">
        {user && <div className="mb-2 truncate text-xs text-gray-600" title={user.email}>{user.name} · {user.role}</div>}
        <Link to="/" className="mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-black/5 hover:text-gray-900">
          <ArrowLeftRight className="w-4 h-4" />
          Modules
        </Link>
        <button
          onClick={logout}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-black/5 hover:text-gray-900"
        >
          <LogOut className="w-4 h-4" />
          Sign out
        </button>
      </div>
    </div>
    </>
  )
}
