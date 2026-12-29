import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { EmployeeBatchGroup } from '@/sales/lib/contactApi'

export interface BatchSelection {
  ownerId: string
  batchId: string
}

interface BatchSelectProps {
  groups: EmployeeBatchGroup[]
  value: BatchSelection | null
  onChange: (selection: BatchSelection | null) => void
  className?: string
  placeholder?: string
}

export default function BatchSelect({
  groups,
  value,
  onChange,
  className = 'w-full',
  placeholder = 'All Batches',
}: BatchSelectProps) {
  const [isOpen, setIsOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([])

  const sortedGroups = useMemo(() => {
    const groupsByOwner = new Map<string, EmployeeBatchGroup>()
    groups.forEach((group) => {
      const batches = group.batches.filter((batch) => batch._id)
      if (!group.employeeId || !batches.length) return
      const existing = groupsByOwner.get(group.employeeId)
      if (existing) {
        existing.batches = [...existing.batches, ...batches]
      } else {
        groupsByOwner.set(group.employeeId, { ...group, batches })
      }
    })

    return Array.from(groupsByOwner.values())
      .filter((group) => group.batches.length > 0)
      .map((group) => ({
        ...group,
        batches: [...group.batches].sort((left, right) => left.batchNumber - right.batchNumber),
      }))
      .sort((left, right) => left.employeeName.localeCompare(right.employeeName) || left.employeeId.localeCompare(right.employeeId))
  }, [groups])

  const selectedGroup = value ? sortedGroups.find((group) => group.employeeId === value.ownerId) : undefined
  const selectedBatch = selectedGroup?.batches.find((batch) => batch._id === value?.batchId)
  const selectedLabel = selectedGroup && selectedBatch
    ? `${selectedGroup.employeeName} · Batch ${selectedBatch.batchNumber}`
    : placeholder

  useEffect(() => {
    if (!isOpen) return
    const handlePointerDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setIsOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    optionRefs.current[0]?.focus()
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  const focusOption = (index: number) => {
    const optionCount = optionRefs.current.filter(Boolean).length
    if (!optionCount) return
    const nextIndex = (index + optionCount) % optionCount
    optionRefs.current[nextIndex]?.focus()
  }

  const handleOptionKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault()
      focusOption(index + 1)
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault()
      focusOption(index - 1)
    }
  }

  let optionIndex = 0

  return (
    <div ref={rootRef} className="relative inline-block text-left">
      <style>{`
        .batch-select-option:not([aria-pressed="true"]):hover {
          background-color: var(--select-highlight, #F8F7F3);
        }
      `}</style>
      <button
        ref={triggerRef}
        type="button"
        className={`${className} inline-flex items-center justify-between gap-2 rounded-lg border border-[#E1E4EA] bg-white px-3 py-2.5 text-left text-sm text-[#344054]`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
      </button>
      {isOpen ? (
        <div role="dialog" aria-label="Select a batch" className="absolute left-0 top-full z-50 mt-2 max-h-80 w-max min-w-full max-w-[min(22rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border border-[#E1E4EA] bg-white p-2 shadow-lg">
          <button
            ref={(element) => { optionRefs.current[0] = element }}
            type="button"
            className="batch-select-option flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm text-[#344054] focus:outline-none focus:ring-2 focus:ring-[#3867E8]"
            aria-pressed={!value}
            onKeyDown={(event) => handleOptionKeyDown(event, 0)}
            onClick={() => {
              onChange(null)
              setIsOpen(false)
              triggerRef.current?.focus()
            }}
          >
            <span>All Batches</span>
            {!value ? <Check className="h-4 w-4 text-[#3867E8]" aria-hidden="true" /> : null}
          </button>
          <div className="mt-2 space-y-3">
            {sortedGroups.map((group) => (
              <section key={group.employeeId} className="border-t border-[#EFECE5] pt-2">
                <h3 className="px-2 pb-2 text-sm font-bold text-[#344054]">{group.employeeName}</h3>
                <div className="grid grid-cols-3 gap-2 px-2">
                  {group.batches.map((batch) => {
                    if (!batch._id) return null
                    const batchId = batch._id
                    optionIndex += 1
                    const currentOptionIndex = optionIndex
                    const isSelected = value?.ownerId === group.employeeId && value.batchId === batchId
                    return (
                      <button
                        key={batchId}
                        ref={(element) => { optionRefs.current[currentOptionIndex] = element }}
                        type="button"
                        className={`batch-select-option h-9 w-9 rounded-md text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#3867E8] ${isSelected ? 'bg-[#3867E8] text-white' : 'text-[#344054]'}`}
                        title={`Batch ${batch.batchNumber}: ${batch.customerCount} contacts`}
                        aria-label={`Batch ${batch.batchNumber}: ${batch.customerCount} contacts`}
                        aria-pressed={isSelected}
                        onKeyDown={(event) => handleOptionKeyDown(event, currentOptionIndex)}
                        onClick={() => {
                          onChange({ ownerId: group.employeeId, batchId })
                          setIsOpen(false)
                          triggerRef.current?.focus()
                        }}
                      >
                        {batch.batchNumber}
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
