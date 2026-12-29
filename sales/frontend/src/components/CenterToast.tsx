import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'

interface CenterToastProps {
  message: string
  duration?: number
  onClose?: () => void
}

export function CenterToast({ message, duration = 2000, onClose }: CenterToastProps) {
  const [isVisible, setIsVisible] = useState(true)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsVisible(false)
      onClose?.()
    }, duration)

    return () => window.clearTimeout(timer)
  }, [duration, onClose])

  if (!isVisible) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/20 px-4" role="status" aria-live="polite">
      <div className="flex w-full max-w-sm items-center gap-3 rounded-lg border border-green-200 bg-white px-5 py-4 text-green-900 shadow-xl">
        <Check className="h-5 w-5 shrink-0 text-green-600" />
        <span className="text-sm font-medium">{message}</span>
      </div>
    </div>
  )
}
