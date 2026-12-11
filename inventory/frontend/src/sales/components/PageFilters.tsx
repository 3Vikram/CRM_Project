import { useEffect, useState } from 'react'
import { ListFilter } from 'lucide-react'

export type PageFilterField = {
  key: string
  label: string
  type: 'select' | 'date' | 'text'
  options?: Array<string | { value: string; label: string }>
}

export type PageFilterValues = Record<string, string>

type PageFiltersProps = {
  fields: PageFilterField[]
  values: PageFilterValues
  isOpen: boolean
  onApply: (values: PageFilterValues) => void
  onClear: () => void
  onClose: () => void
}

type PageFiltersToggleProps = {
  isOpen: boolean
  onClick: () => void
}

export function PageFiltersToggle({ isOpen, onClick }: PageFiltersToggleProps) {
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-controls="page-filters-panel"
      onClick={onClick}
      className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7663A8] ${isOpen ? 'border-[#172640] bg-[#172640] text-white hover:bg-[#243958]' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
    >
      <ListFilter className="h-4 w-4" />
      Filters
    </button>
  )
}

export function PageFilters({ fields, values, isOpen, onApply, onClear, onClose }: PageFiltersProps) {
  const [draft, setDraft] = useState<PageFilterValues>(values)

  useEffect(() => {
    setDraft(values)
  }, [values])

  const updateField = (key: string, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  if (!isOpen) return null

  return (
    <section
      id="page-filters-panel"
      aria-label="Page filters"
      className="rounded-xl border border-slate-200 bg-slate-50 p-4"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {fields.map((field) => (
          <label key={field.key} className="flex min-w-0 flex-col gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
            <span>{field.label}</span>
            {field.type === 'select' ? (
              <select
                value={draft[field.key] ?? ''}
                onChange={(event) => updateField(field.key, event.target.value)}
                className="h-9 min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal normal-case tracking-normal text-slate-800 outline-none focus:border-[#7663A8] focus:ring-2 focus:ring-[#7663A8]/15"
              >
                <option value="">All</option>
                {(field.options ?? []).map((option) => {
                  const value = typeof option === 'string' ? option : option.value
                  const label = typeof option === 'string' ? option : option.label
                  return <option key={value} value={value}>{label}</option>
                })}
              </select>
            ) : (
              <input
                type={field.type}
                value={draft[field.key] ?? ''}
                onChange={(event) => updateField(field.key, event.target.value)}
                className="h-9 min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-sm font-normal normal-case tracking-normal text-slate-800 outline-none focus:border-[#7663A8] focus:ring-2 focus:ring-[#7663A8]/15"
              />
            )}
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-end gap-2 border-t border-slate-200 pt-3">
        <button
          type="button"
          onClick={() => {
            setDraft({})
            onClear()
            onClose()
          }}
          className="h-9 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7663A8]"
        >
          Clear Filters
        </button>
        <button
          type="button"
          onClick={() => {
            onApply(draft)
            onClose()
          }}
          className="h-9 rounded-lg bg-[#172640] px-3 text-sm font-semibold text-white hover:bg-[#243958] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7663A8]"
        >
          Apply Filters
        </button>
      </div>
    </section>
  )
}
