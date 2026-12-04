import { getAuthHeaders } from './apiAuth'

export const NOTIFICATIONS_UPDATED_EVENT = 'sales:notifications-updated'

export type NotificationItem = {
  id: string
  category: string
  module: string
  title: string
  description: string
  createdAt: string
  link: string
  mine: boolean
}

export function announceNotificationsUpdated() {
  window.dispatchEvent(new Event(NOTIFICATIONS_UPDATED_EVENT))
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  try {
    const response = await fetch('/api/notifications', { headers: getAuthHeaders() })
    if (!response.ok) return []
    const result = await response.json() as { success?: boolean; data?: NotificationItem[] }
    return Array.isArray(result.data) ? result.data : []
  } catch {
    return []
  }
}
