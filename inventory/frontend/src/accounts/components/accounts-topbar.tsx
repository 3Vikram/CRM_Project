import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Command, Menu, Search } from 'lucide-react'
import { useAuth } from '@/accounts/lib/auth'
import { useAccounting } from './accounting-context'
import { sections } from './accounts-sidebar'
import { useDebounced } from '@/accounts/lib/useDebounced'
import { searchAll } from '@/accounts/lib/search'
import { useBankPayments, usePurchaseInvoices, useVouchers } from '@/accounts/lib/queries/accounting'
import { useSalesInvoices } from '@/accounts/lib/queries/sales-invoices'
import { useBuyers } from '@/accounts/lib/queries/buyers'

const PAGES = () => sections.flatMap((s) => s.items.map((i) => ({ label: i.label, href: i.href })))
const field = 'h-10 w-full rounded-full border border-[#E0DBCF] bg-white pl-10 pr-14 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-gray-900 focus:ring-2 focus:ring-gray-900/10'

// Ctrl/Cmd+K opens the palette. The data hooks live in <Palette>, which only mounts while searching,
// so nothing is fetched until the user actually uses search.
function GlobalSearch() {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setArmed(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="relative w-full max-w-xl">
      {armed ? <Palette onDone={() => setArmed(false)} /> : (
        <>
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input readOnly aria-label="Search" placeholder="Search pages, invoices, payments, buyers…" className={`${field} cursor-text`} onFocus={() => setArmed(true)} />
          <span className="pointer-events-none absolute right-3.5 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 text-xs text-gray-400 sm:flex"><Command className="h-3 w-3" />K</span>
        </>
      )}
    </div>
  )
}

function Palette({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate()
  const { companyId } = useAccounting()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const term = useDebounced(q, 200)
  const pi = usePurchaseInvoices(companyId)
  const bp = useBankPayments(companyId)
  const jv = useVouchers(companyId, 'journal')
  const si = useSalesInvoices(companyId)
  const buyers = useBuyers()
  const loading = pi.isLoading || bp.isLoading || jv.isLoading || si.isLoading || buyers.isLoading
  const groups = useMemo(() => searchAll(term, {
    pages: PAGES(), purchaseInvoices: pi.data, bankPayments: bp.data, vouchers: jv.data, saleInvoices: si.data, buyers: buyers.data,
  }), [term, pi.data, bp.data, jv.data, si.data, buyers.data])
  const flat = groups.flatMap((g) => g.items)
  useEffect(() => setActive(0), [term])

  const go = (href: string) => { onDone(); navigate(href) }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onDone() }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (flat.length ? (i + 1) % flat.length : 0)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (flat.length ? (i - 1 + flat.length) % flat.length : 0)) }
    else if (e.key === 'Enter' && flat[active]) { e.preventDefault(); go(flat[active].href) }
  }
  let n = -1
  return (
    <>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input autoFocus role="combobox" aria-expanded aria-controls="acc-search-list" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} onBlur={onDone}
        placeholder="Search pages, invoices, payments, buyers…" className={field} />
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[11px] text-gray-400">Esc</span>
      {q.trim() && (
        <div id="acc-search-list" role="listbox" onMouseDown={(e) => e.preventDefault()} className="absolute left-0 right-0 top-12 max-h-[70vh] overflow-auto rounded-2xl border border-[#E0DBCF] bg-white py-2 shadow-xl">
          {groups.map((g) => (
            <div key={g.title}>
              <div className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">{g.title}</div>
              {g.items.map((it) => {
                const i = ++n
                return (
                  <button key={g.title + it.key} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(it.href)}
                    className={`flex w-full items-baseline justify-between gap-3 px-4 py-2 text-left text-sm ${i === active ? 'bg-[#F0EEE7]' : ''}`}>
                    <span className="font-medium text-gray-900">{it.label}</span>
                    {it.sub && <span className="truncate text-xs text-gray-500">{it.sub}</span>}
                  </button>
                )
              })}
            </div>
          ))}
          {!groups.length && <div className="px-4 py-3 text-sm text-gray-500">{loading || q !== term ? 'Searching…' : `Nothing matches “${q.trim()}”.`}</div>}
          {!!groups.length && loading && <div className="px-4 pt-1 text-xs text-gray-400">Still loading more results…</div>}
        </div>
      )}
    </>
  )
}

export function AccountsTopBar({ onMenu }: { onMenu?: () => void }) {
  const { user } = useAuth()
  const initials = user ? user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') : 'AC'
  return (
    <header className="accounts-topbar fixed left-0 right-0 top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-[#E7E3DA] bg-[#F0EEE7]/95 px-4 backdrop-blur lg:left-56 lg:px-8">
      <button aria-label="Open menu" onClick={onMenu} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-700 hover:bg-black/5 lg:hidden"><Menu className="h-5 w-5" /></button>
      <GlobalSearch />
      <div className="flex shrink-0 items-center gap-3 border-l border-[#E0DBCF] pl-3 lg:ml-3 lg:pl-5">
        <div className="hidden text-right leading-tight sm:block">
          <div className="text-sm font-semibold text-gray-900">{user?.name}</div>
          <div className="text-xs text-gray-500">Accounts · Finance</div>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-900 text-sm font-semibold text-white">{initials}</div>
      </div>
    </header>
  )
}
