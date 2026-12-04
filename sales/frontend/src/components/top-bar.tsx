'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, RefreshCw } from 'lucide-react'
import { clearStoredAuth } from '@/lib/auth'
import { fetchSalesNotifications, SALES_NOTIFICATIONS_UPDATED_EVENT, type SalesNotification } from '@/lib/notificationApi'

interface TopBarProps {
  userName?: string
  userRole?: string
  userInitials?: string
  onMenuClick?: () => void
}

export function TopBar({
  userName = 'Anaya Patel',
  userRole = 'Sales · Bengaluru',
  userInitials = 'AP',
}: TopBarProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState<SalesNotification[]>([])
  const [isLoadingNotifications, setIsLoadingNotifications] = useState(false)
  const [notificationError, setNotificationError] = useState('')
  const menuRef = useRef<HTMLDivElement | null>(null)
  const notificationRef = useRef<HTMLDivElement | null>(null)
  const navigate = useNavigate()

  const loadNotifications = useCallback(async () => {
    setIsLoadingNotifications(true)
    try {
      setNotifications(await fetchSalesNotifications())
      setNotificationError('')
    } catch (error) {
      console.error('Unable to load CRM notifications:', error)
      setNotificationError('Unable to load notifications.')
    } finally {
      setIsLoadingNotifications(false)
    }
  }, [])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      if (menuRef.current && !menuRef.current.contains(target)) setIsMenuOpen(false)
      if (notificationRef.current && !notificationRef.current.contains(target)) setIsNotificationsOpen(false)
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    void loadNotifications()
    const handleNotificationUpdate = () => { void loadNotifications() }
    window.addEventListener(SALES_NOTIFICATIONS_UPDATED_EVENT, handleNotificationUpdate)
    return () => {
      window.removeEventListener(SALES_NOTIFICATIONS_UPDATED_EVENT, handleNotificationUpdate)
    }
  }, [loadNotifications])

  const handleProfile = () => {
    setIsMenuOpen(false)
    navigate('/sales/profile')
  }

  const handleLogout = () => {
    setIsMenuOpen(false)
    localStorage.removeItem('sales_logged_in')
    clearStoredAuth()
    navigate('/sales', { replace: true })
  }

  return (
    <div className="fixed inset-x-0 top-0 z-50 flex h-16 items-center justify-between border-b border-[#E7E3DA] bg-[#F0EEE7] px-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold tracking-wide text-[#1F1D1A]">Synov IT Services</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative" ref={notificationRef}>
          <button
            type="button"
            aria-label={`Notifications${notifications.length ? `, ${notifications.length} items` : ''}`}
            aria-expanded={isNotificationsOpen}
            onClick={() => {
              const willOpen = !isNotificationsOpen
              setIsNotificationsOpen(willOpen)
              setIsMenuOpen(false)
              if (willOpen) void loadNotifications()
            }}
            className="relative flex h-9 w-9 items-center justify-center rounded-full border border-[#D6D1C7] bg-[#F8F7F3] text-[#1F1D1A] transition hover:bg-[#EAE5DC]"
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {notifications.length > 0 && (
              <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-[#B42318] px-1 text-center text-[10px] font-semibold leading-4 text-white">
                {notifications.length > 99 ? '99+' : notifications.length}
              </span>
            )}
          </button>

          {isNotificationsOpen && (
            <section aria-label="CRM notifications" className="absolute right-0 top-full mt-2 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-[#E7E3DA] bg-white shadow-xl">
              <div className="flex items-center justify-between border-b border-[#EFECE5] px-4 py-3">
                <h2 className="text-sm font-semibold text-gray-900">Notifications</h2>
                <button
                  type="button"
                  aria-label="Refresh notifications"
                  onClick={() => void loadNotifications()}
                  disabled={isLoadingNotifications}
                  className="rounded-md p-1.5 text-gray-500 hover:bg-[#F2EFE8] disabled:opacity-50"
                >
                  <RefreshCw className={`h-4 w-4 ${isLoadingNotifications ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <div className="max-h-[min(70vh,28rem)] overflow-y-auto">
                {isLoadingNotifications && notifications.length === 0 ? (
                  <p className="px-4 py-6 text-center text-sm text-gray-500">Loading notifications…</p>
                ) : notificationError ? (
                  <div className="px-4 py-5 text-center">
                    <p role="alert" className="text-sm text-red-600">{notificationError}</p>
                    <button type="button" onClick={() => void loadNotifications()} className="mt-2 text-sm font-medium text-gray-700 underline">Try again</button>
                  </div>
                ) : notifications.length === 0 ? (
                  <p className="px-4 py-6 text-center text-sm text-gray-500">No notifications.</p>
                ) : (
                  notifications.map((notification) => (
                    <button
                      key={notification.id}
                      type="button"
                      onClick={() => {
                        setIsNotificationsOpen(false)
                        navigate(notification.link || '/sales/leads')
                      }}
                      className="block w-full border-b border-[#F1EEE8] px-4 py-3 text-left transition last:border-b-0 hover:bg-[#FAF8F2]"
                    >
                      <span className="block text-sm font-semibold text-gray-900">{notification.title}</span>
                      <span className="mt-1 block text-xs leading-5 text-gray-600">{notification.description}</span>
                      {notification.leadId && <span className="mt-1 block text-[11px] font-medium text-gray-500">Lead ID: {notification.leadId}</span>}
                    </button>
                  ))
                )}
              </div>
            </section>
          )}
        </div>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="Open profile menu"
            onClick={() => {
              setIsMenuOpen((prev) => !prev)
              setIsNotificationsOpen(false)
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D6D1C7] bg-[#F8F7F3] text-[#1F1D1A] transition hover:bg-[#EAE5DC]"
          >
            <span aria-hidden="true" className="text-2xl leading-none">👤</span>
          </button>

          {isMenuOpen ? (
            <div className="absolute right-0 top-full mt-2 w-40 overflow-hidden rounded-lg border border-[#E7E3DA] bg-white shadow-lg">
              <button
                type="button"
                onClick={handleProfile}
                className="flex w-full items-center px-3 py-2 text-left text-sm text-[#1F1D1A] transition hover:bg-[#F8F7F3]"
              >
                Profile
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex w-full items-center px-3 py-2 text-left text-sm text-[#1F1D1A] transition hover:bg-[#F8F7F3]"
              >
                Logout
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
