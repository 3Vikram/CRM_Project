import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { AlertCircle, Check, Info, X } from 'lucide-react'

type Kind = 'success' | 'error' | 'info'
type Item = { id: number; kind: Kind; message: string }
type Api = { success: (m: string) => void; error: (m: string) => void; info: (m: string) => void }

const noop = () => {}
const Context = createContext<Api>({ success: noop, error: noop, info: noop })

/** const toast = useToast(); toast.success('Purchase invoice PI-0004 posted'); toast.error(err) */
export const useToast = () => useContext(Context)

/** Turns whatever a mutation threw into a message. */
export const errMessage = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback)

const STYLE: Record<Kind, string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  error: 'border-red-200 bg-red-50 text-red-900',
  info: 'border-sky-200 bg-sky-50 text-sky-900',
}
const ICON = { success: Check, error: AlertCircle, info: Info }

export function ToasterProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Item[]>([])
  const nextId = useRef(1)
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), [])
  const push = useCallback((kind: Kind, message: string) => {
    const id = nextId.current++
    setItems((l) => [...l.slice(-3), { id, kind, message }])
    setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 3500)
  }, [dismiss])
  const api = useMemo<Api>(() => ({ success: (m) => push('success', m), error: (m) => push('error', m), info: (m) => push('info', m) }), [push])

  return (
    <Context.Provider value={api}>
      {children}
      <div aria-live="polite" data-no-print className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
        {items.map((t) => {
          const Icon = ICON[t.kind]
          return (
            <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg ${STYLE[t.kind]}`}>
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 break-words text-sm font-medium">{t.message}</span>
              <button aria-label="Dismiss" className="shrink-0 opacity-60 hover:opacity-100" onClick={() => dismiss(t.id)}><X className="h-4 w-4" /></button>
            </div>
          )
        })}
      </div>
    </Context.Provider>
  )
}
