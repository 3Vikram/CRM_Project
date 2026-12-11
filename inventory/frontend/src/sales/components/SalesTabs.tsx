import { crmFormTabBaseClass, getCrmFormTabStateClass } from '@/sales/components/formTabStyles'

export interface SalesTabOption<Key extends string> {
  key: Key
  label: string
  id?: string
  controls?: string
}

interface SalesTabsProps<Key extends string> {
  tabs: readonly SalesTabOption<Key>[]
  activeTab: Key
  onChange: (key: Key) => void
  errorTabs?: readonly Key[]
  ariaLabel?: string
}

export function SalesTabs<Key extends string>({
  tabs,
  activeTab,
  onChange,
  errorTabs = [],
  ariaLabel = 'Form sections',
}: SalesTabsProps<Key>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="customer-form-steps sales-form-tabs mb-3 grid w-full items-stretch gap-2"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.key
        const hasError = errorTabs.includes(tab.key)

        return (
          <button
            key={tab.key}
            id={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-current={isActive ? 'step' : undefined}
            aria-controls={tab.controls}
            onClick={() => onChange(tab.key)}
            className={`flex min-h-[48px] min-w-0 items-center justify-center rounded-lg border px-2 py-2 text-center font-semibold sm:px-3 ${crmFormTabBaseClass} ${getCrmFormTabStateClass(isActive)}`}
          >
            <span className="sales-tab-label min-w-0 text-[10px] font-semibold leading-tight sm:text-sm">{tab.label}</span>
            {hasError ? (
              <span
                role="img"
                aria-label="This section has validation errors"
                title="This section has validation errors"
                className="ml-1 inline-block h-2 w-2 shrink-0 rounded-full bg-red-600"
              />
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
