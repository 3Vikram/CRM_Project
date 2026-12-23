import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'

type Ask = { title: string; message: string; confirmLabel: string; onConfirm: () => void }

// const [confirm, confirmDialog] = useConfirm(); render {confirmDialog}; confirm({...}) opens it.
export function useConfirm() {
  const [ask, setAsk] = useState<Ask | null>(null)
  const close = useCallback(() => setAsk(null), [])
  useEffect(() => {
    if (!ask) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ask, close])

  const dialog = ask && (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-gray-950/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close() }}>
      <div role="alertdialog" aria-modal="true" className="w-full max-w-md rounded-2xl border border-[#E7E2D8] bg-white p-6 shadow-[0_24px_70px_rgba(28,25,23,0.28)]">
        <div className="flex gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><AlertTriangle className="h-5 w-5" /></div>
          <div>
            <h2 className="font-serif text-xl font-bold text-gray-900">{ask.title}</h2>
            <p className="mt-1 text-sm leading-5 text-gray-600">{ask.message}</p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button autoFocus className="h-10 rounded-xl border border-[#D9D4C9] bg-white px-4 text-sm font-semibold text-gray-700 hover:bg-[#F8F6F1]" onClick={close}>Keep it</button>
          <button className="h-10 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700" onClick={() => { const fn = ask.onConfirm; close(); fn() }}>{ask.confirmLabel}</button>
        </div>
      </div>
    </div>
  )
  return [setAsk, dialog] as const
}
