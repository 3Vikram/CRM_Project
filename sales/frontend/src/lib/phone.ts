export const PHONE_ERROR_MESSAGE = 'Please enter a valid 10-digit phone number.'

export const normalizePhoneNumber = (value?: string | null) => {
  let normalized = String(value ?? '').trim().replace(/[\s-]/g, '')
  if (normalized.startsWith('+91')) normalized = normalized.slice(3)
  if (normalized.startsWith('0')) normalized = normalized.slice(1)
  return normalized.replace(/\D/g, '')
}

export const isValidPhoneNumber = (value?: string | null) => /^\d{10}$/.test(normalizePhoneNumber(value))
