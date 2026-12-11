interface FieldErrorProps {
  message?: string
}

export function FieldError({ message }: FieldErrorProps) {
  if (!message) return null

  return <p role="alert" className="mt-1 text-xs text-red-600">{message}</p>
}

export const fieldErrorClassName = (message?: string) =>
  message ? '!border-red-500 focus:!border-red-500 focus:!ring-red-200' : ''
