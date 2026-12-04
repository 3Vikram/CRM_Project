import axios from 'axios'
import { getAuthHeaders } from './apiAuth'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api'

export interface SalesNotification {
  id: string
  category: string
  module: string
  title: string
  description: string
  createdAt: string
  link: string
  leadId?: string
}

export const SALES_NOTIFICATIONS_UPDATED_EVENT = 'sales-notifications-updated'

export async function fetchSalesNotifications(): Promise<SalesNotification[]> {
  const { data } = await axios.get<{ data?: SalesNotification[] }>(`${API_BASE_URL}/notifications`, {
    headers: getAuthHeaders(),
  })
  if (!Array.isArray(data?.data)) {
    throw new Error('Invalid notifications response')
  }
  return data.data
}

export function announceSalesNotificationsUpdated() {
  window.dispatchEvent(new Event(SALES_NOTIFICATIONS_UPDATED_EVENT))
}
