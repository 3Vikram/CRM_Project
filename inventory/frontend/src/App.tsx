import axios from 'axios'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { clearInventorySession, installInventoryApiAuthorization } from '@/lib/inventoryAuth'
import { InventoryLayout } from '@/components/inventory-layout'
import ModuleSelectPage from '@/pages/ModuleSelectPage'
import InventoryOverviewPage from '@/pages/InventoryOverviewPage'
import InventoryLoginPage from '@/pages/InventoryLoginPage'
import AccountsLoginPage from '@/accounts/pages/AccountsLoginPage'
import AccountsHomePage from '@/accounts/pages/AccountsHomePage'
import AllAssetsPage from '@/pages/AllAssetsPage'
import InwardingPage from '@/pages/InwardingPage'
import OutwardDashboardPage from '@/pages/OutwardDashboardPage'
import ProductsPage from '@/pages/ProductsPage'
import OutStockPage from '@/pages/inventory/OutStockPage'
import DCTrackingPage from '@/pages/DCTrackingPage'
import BulkDeliveryChallanPage from '@/pages/BulkDeliveryChallanPage'
import ReturnedChallanPage from '@/pages/ReturnedChallanPage'
import PlaceholderPage from '@/pages/PlaceholderPage'
import OutwardEntry from '@/pages/OutwardEntry'
import SerialHistoryPage from '@/pages/inventory/SerialHistoryPage'
import DCHistoryPage from '@/pages/inventory/DCHistoryPage'
import RentalLifecyclePage from '@/pages/RentalLifecyclePage'
import DailyEmailPage from '@/pages/DailyEmailPage'
import DepreciationHistoryPage from '@/pages/DepreciationHistoryPage'
import AccessoriesPage from '@/pages/AccessoriesPage'
import AccessoryLifecyclePage from '@/pages/AccessoryLifecyclePage'
import { Sidebar } from '@/sales/components/sidebar'
import { TopBar } from '@/sales/components/top-bar'
import { getStoredAuth } from '@/sales/lib/auth'
import { hasPermission } from '@/sales/lib/permissions'
import AdminLoginPage from '@/sales/pages/AdminLoginPage'
import SalesLoginPage from '@/sales/pages/SalesLoginPage'
import SalesProfilePage from '@/sales/pages/SalesProfilePage'
import DashboardPage from '@/sales/pages/DashboardPage'
import CustomersPage from '@/sales/pages/CustomersPage'
import CustomerAnalyticsPage from '@/sales/pages/CustomerAnalyticsPage'
import CustomerMappingPage from '@/sales/pages/CustomerMappingPage'
import CustomerFormPage from '@/sales/pages/CustomerFormPage'
import ContactsPage from '@/sales/pages/ContactsPage'
import ContactFormPage from '@/sales/pages/ContactFormPage'
import SuppliersPage from '@/sales/pages/SuppliersPage'
import SupplierFormPage from '@/sales/pages/SupplierFormPage'
import LeadsPage from '@/sales/pages/LeadsPage'
import LeadAnalyticsPage from '@/sales/pages/LeadAnalyticsPage'
import LeadFormPage from '@/sales/pages/LeadFormPage'
import LeadDetailsPage from '@/sales/pages/LeadDetailsPage'
import MailCampaignPage from '@/sales/pages/MailCampaignPage'
import MailCampaignFormPage from '@/sales/pages/MailCampaignFormPage'
import MailCampaignPreviewPage from '@/sales/pages/MailCampaignPreviewPage'
import MailCampaignReportPage from '@/sales/pages/MailCampaignReportPage'
import CalendarPage from '@/sales/pages/CalendarPage'
import SalesInventoryPage from '@/sales/pages/InventoryPage'
import PurchaseOrdersPage from '@/sales/pages/PurchaseOrdersPage'
import SalesDCTrackingPage from '@/sales/pages/DCTrackingPage'
import BillSalePage from '@/sales/pages/BillSalePage'
import SalesPlaceholderPage from '@/sales/pages/PlaceholderPage'
import QuotationDashboardPage from '@/sales/pages/QuotationDashboardPage'
import QuotationTypeSelectPage from '@/sales/pages/QuotationTypeSelectPage'
import ActivityPage from '@/sales/pages/ActivityPage'
import ActivityAnalyticsPage from '@/sales/pages/ActivityAnalyticsPage'
import ActivityFormPage from '@/sales/pages/ActivityFormPage'
import CompanyProfilesPage from '@/sales/pages/CompanyProfilesPage'
import CompanyProfileFormPage from '@/sales/pages/CompanyProfileFormPage'
import QuotationFormPage from '@/sales/pages/QuotationFormPage'
import QuotationEditPage from '@/sales/pages/QuotationEditPage'
import QuotationViewPage from '@/sales/pages/QuotationViewPage'
import FunnelPage from '@/sales/pages/FunnelPage'
import FunnelAnalyticsPage from '@/sales/pages/FunnelAnalyticsPage'
import FunnelFormPage from '@/sales/pages/FunnelFormPage'
import OPFPage from '@/sales/pages/OPFPage'
import OPFGenerateFormPage from '@/sales/pages/OPFGenerateFormPage'
import OPFViewPage from '@/sales/pages/OPFViewPage'
import RenewalsPage from '@/sales/pages/RenewalsPage'
import DataAdminPage from '@/sales/pages/DataAdminPage'
import EmployeesPage from '@/sales/pages/EmployeesPage'
import EmployeeFormPage from '@/sales/pages/EmployeeFormPage'
import ReportsPage from '@/sales/pages/ReportsPage'
import ReportDetailPage from '@/sales/pages/ReportDetailPage'

installInventoryApiAuthorization()

axios.interceptors.request.use((config) => {
  const token = getStoredAuth()?.token
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

const getSalesRoutePermission = (pathname: string): { moduleName: string; action: 'view' | 'create' | 'edit' } | null => {
  if (pathname.startsWith('/sales/profile')) return null
  const moduleRoutes: Array<[string, string]> = [
    ['/sales/dashboard', 'dashboard'],
    ['/sales/customers', 'customers'],
    ['/sales/customer-mapping', 'customerMapping'],
    ['/customers', 'customers'],
    ['/sales/contacts', 'contacts'],
    ['/sales/suppliers', 'suppliers'],
    ['/sales/leads', 'leads'],
    ['/sales/activities', 'activities'],
    ['/sales/calendar', 'calendar'],
    ['/sales/mail-campaign', 'mailCampaign'],
    ['/sales/quotations', 'quotations'],
    ['/sales/quotation', 'quotations'],
    ['/sales/opf', 'opf'],
    ['/sales/funnels', 'funnels'],
    ['/sales/renewals', 'renewals'],
    ['/sales/reports', 'reports'],
    ['/reports', 'reports'],
    ['/sales/data-admin', 'dataAdmin'],
    ['/sales/employees', 'employees'],
    ['/sales/company-profiles', 'companyProfiles'],
    ['/sales/inventory', 'inventory'],
    ['/sales/purchase-orders', 'purchaseOrders'],
    ['/sales/dc-tracking', 'dcTracking'],
    ['/sales/bill-sale', 'billSale'],
  ]
  const matchedRoute = moduleRoutes.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  if (!matchedRoute) return null

  const [, moduleName] = matchedRoute
  const action = /\/(new|create)(\/|$)/.test(pathname)
    ? 'create'
    : /\/(edit|update)(\/|$)/.test(pathname)
      ? 'edit'
      : 'view'

  return { moduleName, action }
}

function SalesAccessDeniedPage() {
  return <div className="flex min-h-full items-center justify-center"><div className="rounded-lg border border-[#E7E3DA] bg-white px-8 py-10 text-center shadow-sm"><h1 className="text-2xl font-semibold text-[#1F1D1A]">Access denied</h1><p className="mt-2 text-sm text-[#6B6657]">You do not have permission to view this module.</p></div></div>
}

function SalesLayout({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()
  const [sidebarExpanded, setSidebarExpanded] = useState(false)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const loggedIn = typeof window !== 'undefined' && Boolean(getStoredAuth()?.token)

  if (!loggedIn) {
    return <Navigate to="/sales" replace state={{ from: pathname }} />
  }

  const isDashboard = pathname === '/sales' || pathname.startsWith('/sales/dashboard')
  const requiredPermission = getSalesRoutePermission(pathname)
  const canView = !requiredPermission || hasPermission(requiredPermission.moduleName, requiredPermission.action)
  if (import.meta.env.DEV && requiredPermission) {
    const permissions = getStoredAuth()?.user.permissions
    const modulePermission = requiredPermission.moduleName === 'dashboard'
      ? permissions?.dashboard
      : permissions?.[requiredPermission.moduleName]
    const permissionValue = modulePermission && typeof modulePermission === 'object'
      ? modulePermission[requiredPermission.action]
      : modulePermission
    console.debug('[Sales route permission diagnostic]', {
      pathname,
      module: requiredPermission.moduleName,
      action: requiredPermission.action,
      permissionValue,
      allowed: canView,
    })
  }

  return (
    <div className="sales-module-typography flex h-screen overflow-hidden bg-[#F8F7F3]">
      <Sidebar
        isExpanded={sidebarExpanded}
        isMobileOpen={mobileSidebarOpen}
        onToggle={() => setSidebarExpanded((expanded) => !expanded)}
        onClose={() => setMobileSidebarOpen(false)}
        onDesktopHoverEnter={() => setSidebarExpanded(true)}
        onDesktopHoverLeave={() => setSidebarExpanded(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenuClick={() => {
          if (window.matchMedia('(max-width: 767px)').matches) {
            setMobileSidebarOpen((open) => !open)
          } else {
            setSidebarExpanded((expanded) => !expanded)
          }
        }} />
        <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-5 py-3">
          {canView
            ? isDashboard ? children : <div className="sales-page-content">{children}</div>
            : <SalesAccessDeniedPage />}
        </main>
      </div>
    </div>
  )
}

function SalesRoutes() {
  const page = (element: React.ReactNode): React.ReactNode => <SalesLayout>{element}</SalesLayout>
  const routes: Array<[string, React.ReactNode]> = [
    ['/sales', <SalesLoginPage />],
    ['/sales/access-denied', page(<SalesAccessDeniedPage />)],
    ['/sales/profile', page(<SalesProfilePage />)],
    ['/sales/dashboard', typeof window !== 'undefined' && Boolean(getStoredAuth()?.token) ? page(<DashboardPage />) : <Navigate to="/sales" replace />],
    ['/sales/customers', page(<CustomersPage />)],
    ['/sales/customers/analytics', page(<CustomerAnalyticsPage />)],
    ['/sales/customer-mapping', page(<CustomerMappingPage />)],
    ['/sales/contacts', page(<ContactsPage />)],
    ['/sales/contacts/new', page(<ContactFormPage />)],
    ['/sales/contacts/edit/:id', page(<ContactFormPage />)],
    ['/sales/suppliers', page(<SuppliersPage />)],
    ['/sales/suppliers/new', page(<SupplierFormPage />)],
    ['/sales/suppliers/edit/:id', page(<SupplierFormPage />)],
    ['/customers', page(<Navigate to="/sales/customers" replace />)],
    ['/customers/new', page(<CustomerFormPage />)],
    ['/customers/edit/:id', page(<CustomerFormPage />)],
    ['/sales/leads', page(<LeadsPage />)],
    ['/sales/leads/analytics', page(<LeadAnalyticsPage />)],
    ['/sales/leads/new', page(<LeadFormPage />)],
    ['/sales/leads/edit/:id', page(<LeadFormPage />)],
    ['/sales/leads/:id', page(<LeadDetailsPage />)],
    ['/sales/mail-campaign', page(<MailCampaignPage />)],
    ['/sales/mail-campaign/new', page(<MailCampaignFormPage />)],
    ['/sales/mail-campaign/drafts', page(<MailCampaignPage statusFilter="Draft" />)],
    ['/sales/mail-campaign/scheduled', page(<MailCampaignPage statusFilter="Scheduled" />)],
    ['/sales/mail-campaign/sent', page(<MailCampaignPage statusFilter="Sent" />)],
    ['/sales/mail-campaign/edit/:id', page(<MailCampaignFormPage />)],
    ['/sales/mail-campaign/view/:id', page(<MailCampaignPreviewPage />)],
    ['/sales/inventory', page(<SalesInventoryPage />)],
    ['/sales/purchase-orders', page(<PurchaseOrdersPage />)],
    ['/sales/dc-tracking', page(<SalesDCTrackingPage />)],
    ['/sales/bill-sale', page(<BillSalePage />)],
    ['/sales/calendar', page(<CalendarPage />)],
    ['/sales/activities/analytics', page(<ActivityAnalyticsPage />)],
    ['/sales/activities', page(<ActivityPage />)],
    ['/sales/opf', page(<OPFPage />)],
    ['/sales/opf/new', page(<OPFGenerateFormPage />)],
    ['/sales/opf/:id', page(<OPFViewPage />)],
    ['/sales/opf/edit/:id', page(<OPFGenerateFormPage />)],
    ['/sales/renewals', page(<RenewalsPage />)],
    ['/sales/activities/new', page(<ActivityFormPage />)],
    ['/sales/activities/edit/:id', page(<ActivityFormPage />)],
    ['/sales/funnels/analytics', page(<FunnelAnalyticsPage />)],
    ['/sales/funnels', page(<FunnelPage />)],
    ['/sales/funnels/new', page(<FunnelFormPage />)],
    ['/sales/funnels/edit/:id', page(<FunnelFormPage />)],
    ['/sales/company-profiles', page(<CompanyProfilesPage />)],
    ['/sales/company-profiles/new', page(<CompanyProfileFormPage />)],
    ['/sales/company-profiles/edit/:id', page(<CompanyProfileFormPage />)],
    ['/sales/quotations', page(<QuotationTypeSelectPage />)],
    ['/sales/quotation', page(<QuotationDashboardPage />)],
    ['/sales/quotations/new/:type', page(<QuotationFormPage />)],
    ['/sales/quotations/view/:id', page(<QuotationViewPage />)],
    ['/sales/quotations/edit/:id', page(<QuotationEditPage />)],
    ['/sales/quotations/:type', page(<QuotationDashboardPage />)],
    ['/sales/reports', page(<SalesPlaceholderPage module="Reports" />)],
    ['/sales/reports/leads', page(<SalesPlaceholderPage module="Lead Reports" />)],
    ['/sales/reports/customers', page(<SalesPlaceholderPage module="Customer Reports" />)],
    ['/sales/reports/quotations', page(<SalesPlaceholderPage module="Quotation Reports" />)],
    ['/sales/reports/sales', page(<SalesPlaceholderPage module="Sales Reports" />)],
    ['/sales/reports/mail-campaigns/:id', page(<MailCampaignReportPage />)],
    ['/sales/reports/mail-campaigns', page(<MailCampaignReportPage />)],
    ['/sales/reports/activities', page(<SalesPlaceholderPage module="Activity Reports" />)],
    ['/reports', page(<ReportsPage />)],
    ['/reports/:reportKey', page(<ReportDetailPage />)],
    ['/sales/data-admin', page(<DataAdminPage />)],
    ['/sales/employees', page(<EmployeesPage />)],
    ['/sales/employees/new', page(<EmployeeFormPage />)],
    ['/sales/employees/edit/:id', page(<EmployeeFormPage />)],
    ['/sales/data-admin/import', page(<SalesPlaceholderPage module="Import Data" />)],
    ['/sales/data-admin/export', page(<SalesPlaceholderPage module="Export Data" />)],
    ['/sales/data-admin/user-management', page(<EmployeesPage />)],
    ['/sales/data-admin/role-management', page(<SalesPlaceholderPage module="Role Management" />)],
    ['/sales/data-admin/master-data', page(<SalesPlaceholderPage module="Master Data" />)],
    ['/sales/data-admin/country-master', page(<SalesPlaceholderPage module="Country Master" />)],
    ['/sales/data-admin/state-master', page(<SalesPlaceholderPage module="State Master" />)],
    ['/sales/data-admin/city-master', page(<SalesPlaceholderPage module="City Master" />)],
    ['/sales/data-admin/lead-source-master', page(<SalesPlaceholderPage module="Lead Source Master" />)],
    ['/sales/data-admin/industry-master', page(<SalesPlaceholderPage module="Industry Master" />)],
    ['/sales/data-admin/designation-master', page(<SalesPlaceholderPage module="Designation Master" />)],
    ['/sales/data-admin/email-templates', page(<SalesPlaceholderPage module="Email Templates" />)],
    ['/sales/data-admin/activity-types', page(<SalesPlaceholderPage module="Activity Types" />)],
    ['/sales/settings', page(<SalesPlaceholderPage module="Settings" />)],
  ]

  return (
    <Routes>
      <Route path="/admin-login" element={getStoredAuth('admin') ? <Navigate to="/sales/dashboard" replace /> : <AdminLoginPage />} />
      {routes.map(([path, element]) => <Route key={path} path={path} element={element} />)}
      <Route path="*" element={<Navigate to="/sales" replace />} />
    </Routes>
  )
}

function InventoryRoutes() {
  return (
      <Routes>
        {/* Landing: choose a module */}
        <Route path="/" element={<ModuleSelectPage />} />
        {/* Inventory module — standalone module */}
        <Route path="/inventory/login" element={<InventoryLoginPage />} />
        <Route
          path="/inventory"
          element={
            <InventoryLayout>
              <InventoryOverviewPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/dashboard"
          element={
            <InventoryLayout>
              <Navigate to="/inventory" replace />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/all-assets"
          element={
            <InventoryLayout>
              <Navigate to="/inventory/assets" replace />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/assets"
          element={
            <InventoryLayout>
              <AllAssetsPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/in-stock"
          element={
            <InventoryLayout>
              <AllAssetsPage initialStatus="IN_STOCK" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/out-stock"
          element={
            <InventoryLayout>
              <OutStockPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/products"
          element={
            <InventoryLayout>
              <ProductsPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/delivery-challan"
          element={
            <InventoryLayout>
              <DCTrackingPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/dc-register"
          element={
            <InventoryLayout>
              <DCTrackingPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/dc-register/bulk"
          element={
            <InventoryLayout>
              <BulkDeliveryChallanPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/dc-register/rc-register"
          element={
            <InventoryLayout>
              <ReturnedChallanPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/inwarding"
          element={
            <InventoryLayout>
              <InwardingPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/outward"
          element={
            <InventoryLayout>
              <OutwardDashboardPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/outwarding"
          element={
            <InventoryLayout>
              <OutwardEntry />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/serial-history/:serialNumber"
          element={
            <InventoryLayout>
              <SerialHistoryPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/dc-history/:serialNumber"
          element={
            <InventoryLayout>
              <DCHistoryPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/rental-lifecycle/:serialNumber"
          element={
            <InventoryLayout>
              <RentalLifecyclePage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/accessory-lifecycle/:accessoryId"
          element={
            <InventoryLayout>
              <AccessoryLifecyclePage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/rent-out"
          element={
            <InventoryLayout>
              <AllAssetsPage initialStatus="RENTED" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/sold-out"
          element={
            <InventoryLayout>
              <AllAssetsPage initialStatus="SOLD" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/returned"
          element={
            <InventoryLayout>
              <AllAssetsPage initialStatus="RETURNED" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/returned-assets"
          element={
            <InventoryLayout>
              <AllAssetsPage initialStatus="RETURNED" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/damaged"
          element={
            <InventoryLayout>
              <AllAssetsPage initialStatus="DAMAGED" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/damaged-lost"
          element={
            <InventoryLayout>
              <Navigate to="/inventory/damaged" replace />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/locations"
          element={
            <InventoryLayout>
              <PlaceholderPage module="Locations" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/vendors"
          element={
            <InventoryLayout>
              <PlaceholderPage module="Vendors" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/reports"
          element={
            <InventoryLayout>
              <PlaceholderPage module="Reports" />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/daily-email"
          element={
            <InventoryLayout>
              <DailyEmailPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/depreciation-history"
          element={
            <InventoryLayout>
              <DepreciationHistoryPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/accessories"
          element={
            <InventoryLayout>
              <AccessoriesPage />
            </InventoryLayout>
          }
        />
        <Route
          path="/inventory/*"
          element={
            <InventoryLayout>
              <Navigate to="/inventory" replace />
            </InventoryLayout>
          }
        />
        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
  )
}

function AccountsRoutes() {
  return (
    <Routes>
      <Route path="/accounts" element={<AccountsLoginPage />} />
      <Route path="/accounts/login" element={<AccountsLoginPage />} />
      <Route path="/accounts/home" element={<AccountsHomePage />} />
      <Route path="*" element={<Navigate to="/accounts/login" replace />} />
    </Routes>
  )
}

function AppRoutes() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (!pathname.startsWith('/inventory')) clearInventorySession()
  }, [pathname])

  useEffect(() => {
    const clearSessionWhenLeavingPage = () => clearInventorySession()
    const redirectRestoredInventoryPage = (event: PageTransitionEvent) => {
      if (event.persisted && window.location.pathname.startsWith('/inventory')) {
        window.location.replace('/inventory/login')
      }
    }
    window.addEventListener('pagehide', clearSessionWhenLeavingPage)
    window.addEventListener('pageshow', redirectRestoredInventoryPage)
    return () => {
      window.removeEventListener('pagehide', clearSessionWhenLeavingPage)
      window.removeEventListener('pageshow', redirectRestoredInventoryPage)
    }
  }, [])



  const isSalesRoute =
    pathname === '/sales' ||
    pathname.startsWith('/sales/') ||
    pathname === '/admin-login' ||
    pathname === '/customers' ||
    pathname.startsWith('/customers/') ||
    pathname === '/reports' ||
    pathname.startsWith('/reports/')

  const isAccountsRoute = pathname === '/accounts' || pathname.startsWith('/accounts/')

  if (isAccountsRoute) return <AccountsRoutes />
  return isSalesRoute ? <SalesRoutes /> : <InventoryRoutes />
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
