import type { ReactNode } from 'react'

interface PageTitleProps {
  children: ReactNode
  subtitle?: ReactNode
  className?: string
}

export default function PageTitle({ children, subtitle, className = '' }: PageTitleProps) {
  return (
    <>
      <h1 className={`sales-page-title ${className}`}>{children}</h1>
      {subtitle ? <p className="sales-page-subtitle">{subtitle}</p> : null}
    </>
  )
}
