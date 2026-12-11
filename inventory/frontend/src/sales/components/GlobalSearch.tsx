import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import axios from 'axios'
import {
  ArrowRight,
  Box,
  Building2,
  CalendarDays,
  FileText,
  Funnel,
  Search,
  Users,
  X,
} from 'lucide-react'
import { getAuthHeaders } from '@/sales/lib/apiAuth'

export type GlobalSearchModule = 'customer' | 'funnel' | 'quotations' | 'leads' | 'activities'

export interface GlobalSearchPage {
  href: string
  label: string
  searchModule?: GlobalSearchModule
}

type ModuleKey = GlobalSearchModule

interface SearchRecord {
  id: string
  customerId?: string
  companyName?: string
  contactName?: string
  email?: string
  phone?: string
  createdBy?: string
  funnelNo?: string
  quoteNo?: string
  amount?: number
  stage?: string
  closure?: string
  items?: string[]
  leadId?: string
  status?: string
  activityId?: string
  activityType?: string
  activityDate?: string
}

interface ModuleResults {
  total: number
  results: SearchRecord[]
}

type SearchResponse = Record<ModuleKey, ModuleResults>

interface GlobalSearchProps {
  navigationItems: GlobalSearchPage[]
}

const moduleDefinitions: Array<{
  key: ModuleKey
  Icon: typeof Building2
}> = [
  { key: 'customer', Icon: Building2 },
  { key: 'funnel', Icon: Funnel },
  { key: 'quotations', Icon: FileText },
  { key: 'leads', Icon: Users },
  { key: 'activities', Icon: CalendarDays },
]

const emptyResults = (): SearchResponse => ({
  customer: { total: 0, results: [] },
  funnel: { total: 0, results: [] },
  quotations: { total: 0, results: [] },
  leads: { total: 0, results: [] },
  activities: { total: 0, results: [] },
})

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const Highlight = ({ value, query }: { value: string; query: string }) => {
  if (!query.trim()) return <>{value}</>
  const parts = value.split(new RegExp(`(${escapeRegex(query.trim())})`, 'ig'))
  return (
    <>
      {parts.map((part, index) => part.toLowerCase() === query.trim().toLowerCase()
        ? <mark key={`${part}-${index}`} className="rounded bg-yellow-100 px-0.5 text-inherit">{part}</mark>
        : part)}
    </>
  )
}

const formatAmount = (value?: number) => value !== undefined && Number.isFinite(value)
  ? `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value)}`
  : ''

const getListPath = (moduleName: ModuleKey, query: string) => {
  const search = encodeURIComponent(query)
  if (moduleName === 'customer') return `/sales/customers?search=${search}`
  if (moduleName === 'funnel') return `/sales/funnels?search=${search}`
  if (moduleName === 'quotations') return `/sales/quotations/all?search=${search}`
  if (moduleName === 'activities') return `/sales/activities?search=${search}`
  return `/sales/leads?search=${search}`
}

const getRecordPath = (moduleName: ModuleKey, record: SearchRecord, query: string) => {
  const id = encodeURIComponent(record.id)
  if (moduleName === 'customer') return `/sales/customers?recordId=${id}&search=${encodeURIComponent(query)}`
  if (moduleName === 'funnel' || moduleName === 'quotations') return `/sales/quotations/view/${id}`
  if (moduleName === 'activities') {
    return `/sales/activities?recordId=${id}&search=${encodeURIComponent(record.activityId || query)}`
  }
  return `/sales/leads/${id}`
}

const getRecordTitle = (moduleName: ModuleKey, record: SearchRecord) => {
  if (moduleName === 'funnel') {
    return [record.funnelNo || record.quoteNo, record.companyName].filter(Boolean).join(' • ')
  }
  if (moduleName === 'quotations') {
    return [record.quoteNo, record.companyName].filter(Boolean).join(' • ')
  }
  if (moduleName === 'activities') {
    return [record.companyName, record.activityId].filter(Boolean).join(' • ')
  }
  return record.companyName || record.customerId || record.leadId || 'Sales record'
}

const getRecordMeta = (moduleName: ModuleKey, record: SearchRecord) => {
  const details = moduleName === 'customer'
    ? [record.customerId ? `Customer ID: ${record.customerId}` : '', record.phone, record.email, record.contactName ? `Contact: ${record.contactName}` : '']
    : moduleName === 'funnel'
      ? [record.quoteNo || record.funnelNo, formatAmount(record.amount), record.stage, record.closure ? `Closure: ${record.closure}` : '']
      : moduleName === 'quotations'
        ? [record.companyName, formatAmount(record.amount), record.status]
        : moduleName === 'activities'
          ? [record.activityId, record.activityType, record.activityDate, record.status, record.contactName, record.phone, record.email]
          : [record.leadId, record.contactName, record.phone, record.email, record.status]
  return details.filter(Boolean).join(' • ')
}

export default function GlobalSearch({ navigationItems }: GlobalSearchProps) {
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResponse>(emptyResults)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const pageResults = useMemo(() => {
    const value = query.trim().toLowerCase()
    return value.length < 2
      ? []
      : navigationItems.filter((item) => item.label.toLowerCase().includes(value)).slice(0, 3)
  }, [navigationItems, query])
  const availableModules = useMemo(() => navigationItems.flatMap((item) => {
    if (!item.searchModule) return []
    const definition = moduleDefinitions.find((module) => module.key === item.searchModule)
    return definition ? [{ ...definition, label: item.label }] : []
  }), [navigationItems])
  const visibleModules = useMemo(
    () => moduleDefinitions.flatMap((definition) => {
      const module = availableModules.find((item) => item.key === definition.key)
      return module && results[module.key].total > 0
        ? [module]
        : []
    }),
    [availableModules, results],
  )
  const activeItems = useMemo(() => [
    ...pageResults.map((item) => ({ kind: 'page' as const, item })),
    ...visibleModules.flatMap((module) => results[module.key].results.map((record) => ({
      kind: 'record' as const,
      module: module.key,
      record,
    }))),
  ], [pageResults, results, visibleModules])

  const closeSearch = useCallback(() => setIsOpen(false), [])
  const openSearch = useCallback(() => {
    setIsOpen(true)
    setActiveIndex(0)
  }, [])

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        openSearch()
      } else if (event.key === 'Escape') {
        closeSearch()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [closeSearch, openSearch])

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    const searchText = query.trim()
    if (!isOpen || searchText.length < 2) {
      setResults(emptyResults())
      setIsLoading(false)
      setErrorMessage('')
      return
    }

    let cancelled = false
    setIsLoading(true)
    setErrorMessage('')
    const timeout = window.setTimeout(async () => {
      try {
        const response = await axios.get('/api/sales/global-search', {
          params: { q: searchText },
          headers: getAuthHeaders(),
        })
        if (!cancelled) setResults(response.data?.data || emptyResults())
      } catch (error) {
        if (!cancelled) {
          console.error('Unable to search Sales records:', error)
          setResults(emptyResults())
          setErrorMessage('Unable to search Sales records. Please try again.')
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }, 300)

    return () => {
      cancelled = true
      window.clearTimeout(timeout)
    }
  }, [isOpen, query])

  const openItem = (item: (typeof activeItems)[number]) => {
    if (item.kind === 'page') {
      navigate(item.item.href)
    } else {
      navigate(getRecordPath(item.module, item.record, query.trim()))
    }
    closeSearch()
  }

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && activeItems.length) {
      event.preventDefault()
      setActiveIndex((index) => (index + 1) % activeItems.length)
    } else if (event.key === 'ArrowUp' && activeItems.length) {
      event.preventDefault()
      setActiveIndex((index) => (index - 1 + activeItems.length) % activeItems.length)
    } else if (event.key === 'Enter' && activeItems[activeIndex]) {
      event.preventDefault()
      openItem(activeItems[activeIndex])
    }
  }

  const renderRecord = (moduleName: ModuleKey, record: SearchRecord) => {
    const moduleIndex = activeItems.findIndex((item) => item.kind === 'record'
      && item.module === moduleName && item.record.id === record.id)
    const Icon = moduleDefinitions.find((module) => module.key === moduleName)?.Icon || Box
    const meta = getRecordMeta(moduleName, record)
    return (
      <button
        key={`${moduleName}-${record.id}`}
        type="button"
        onClick={() => openItem({ kind: 'record', module: moduleName, record })}
        onMouseMove={() => setActiveIndex(moduleIndex)}
        className={`w-full rounded-lg px-3 py-2.5 text-left transition ${activeIndex === moduleIndex ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
      >
        <div className="flex items-start gap-3">
          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-800">
              <Highlight value={getRecordTitle(moduleName, record)} query={query} />
            </div>
            <div className="mt-0.5 truncate text-xs text-slate-500">
              <Highlight value={meta} query={query} />
              {record.createdBy ? <span className="ml-2 inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">Created by: <Highlight value={record.createdBy} query={query} /></span> : null}
            </div>
            {['funnel', 'quotations'].includes(moduleName) && record.items?.length ? (
              <div className="mt-1 flex min-w-0 items-center gap-1 text-xs text-slate-500">
                <Box className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate"><Highlight value={`Items: ${record.items.join(', ')}`} query={query} /></span>
              </div>
            ) : null}
          </div>
        </div>
      </button>
    )
  }

  return (
    <>
      <div className="relative hidden min-w-32 max-w-lg flex-1 md:block">
        <button
          type="button"
          onClick={openSearch}
          aria-label="Search Sales pages and records"
          aria-expanded={isOpen}
          className="relative flex w-full items-center rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-left text-sm text-slate-400 outline-none transition hover:border-blue-300 hover:bg-white"
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <span className="flex-1">Search Sales pages...</span>
          <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-400 lg:inline">Ctrl K</kbd>
        </button>
      </div>
      <button
        type="button"
        onClick={openSearch}
        aria-label="Search Sales pages and records"
        aria-expanded={isOpen}
        className="rounded-lg p-1 text-slate-600 hover:bg-slate-100 sm:p-2 md:hidden"
      >
        <Search className="h-5 w-5" />
      </button>
      {isOpen ? createPortal(
        <div
          className="fixed inset-0 z-[100] bg-slate-950/35 px-3 pt-[8vh] backdrop-blur-[1px] sm:px-6"
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeSearch() }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Global Sales search"
            className="mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-slate-100 p-3 sm:gap-3 sm:px-4">
              <Search className="h-5 w-5 shrink-0 text-slate-400" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(event) => { setQuery(event.target.value); setActiveIndex(0) }}
                onKeyDown={handleInputKeyDown}
                placeholder="Search customers, funnels, quotations..."
                aria-label="Search Sales records"
                className="min-w-0 flex-1 bg-transparent py-2 text-sm text-slate-800 outline-none placeholder:text-slate-400 sm:text-base"
              />
              {query ? (
                <button type="button" onClick={() => { setQuery(''); setActiveIndex(0); inputRef.current?.focus() }} aria-label="Clear search" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                  <X className="h-4 w-4" />
                </button>
              ) : null}
              <kbd className="hidden rounded border border-slate-200 px-1.5 py-1 text-[10px] text-slate-400 sm:inline">ESC</kbd>
            </div>
            <div className="max-h-[70vh] overflow-y-auto p-2 sm:p-3">
              {query.trim().length < 2 ? (
                <p className="px-3 py-8 text-center text-sm text-slate-500">Type at least 2 characters to search.</p>
              ) : isLoading ? (
                <div role="status" className="px-3 py-8 text-center text-sm text-slate-500">Searching Sales records...</div>
              ) : errorMessage ? (
                <div role="alert" className="px-3 py-8 text-center text-sm text-rose-600">{errorMessage}</div>
              ) : !pageResults.length && !visibleModules.length ? (
                <p className="px-3 py-8 text-center text-sm text-slate-500">No results found.</p>
              ) : (
                <div className="space-y-3">
                  {pageResults.length ? (
                    <section>
                      <h2 className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Pages</h2>
                      {pageResults.map((item, index) => (
                        <button
                          key={item.href}
                          type="button"
                          onClick={() => openItem({ kind: 'page', item })}
                          onMouseMove={() => setActiveIndex(index)}
                          className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition ${activeIndex === index ? 'bg-slate-100' : 'hover:bg-slate-50'}`}
                        >
                          <Search className="h-4 w-4 text-slate-400" />
                          <Highlight value={item.label} query={query} />
                          <ArrowRight className="ml-auto h-4 w-4 text-slate-300" />
                        </button>
                      ))}
                    </section>
                  ) : null}
                  {visibleModules.map((module) => {
                    const moduleResult = results[module.key]
                    const Icon = module.Icon
                    return (
                      <section key={module.key}>
                        <div className="flex items-center gap-2 px-3 pb-1">
                          <Icon className="h-4 w-4 text-slate-500" />
                          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{module.label}</h2>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">{moduleResult.total}</span>
                        </div>
                        {moduleResult.results.map((record) => renderRecord(module.key, record))}
                        {moduleResult.total > moduleResult.results.length ? (
                          <button
                            type="button"
                            onClick={() => { navigate(getListPath(module.key, query.trim())); closeSearch() }}
                            className="ml-10 mt-1 inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                          >
                            Show more ({moduleResult.total - moduleResult.results.length}) <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </section>
                    )
                  })}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-[10px] text-slate-400">
              <span>Use ↑ ↓ to navigate · Enter to open</span>
              <span>{activeItems.length} results</span>
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  )
}
