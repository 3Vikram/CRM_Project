import axios from 'axios';
import { getAuthHeaders } from './apiAuth';
import { clearApiCache, getCachedResponse } from './apiCache';

const API_BASE_URL = '/api';

export interface CustomerApiRecord {
  _id: string;
  customerId?: string;
  companyName?: string;
  customerName?: string;
  accountType?: string;
  contacts?: Array<{
    name?: string;
    email?: string;
    phone?: string;
    designation?: string;
  }>;
  email?: string;
  phone?: string;
  status?: 'Active' | 'Inactive';
  industry?: string;
  assignedEmployees?: Array<{ employeeId?: string; employeeName?: string }>;
  approvalStatus?: string;
  approvedBy?: string;
  approvedAt?: string;
  approval?: { status?: string; approvedBy?: string; approvedAt?: string };
  notes?: string;
  createdAt?: string;
  billToAddress?: {
    addressLine1?: string;
    city?: string;
    state?: string;
    area?: string;
    country?: string;
    pincode?: string;
  };
  shipToSameAsBilling?: boolean;
  shipToAddress?: {
    addressLine1?: string;
    city?: string;
    state?: string;
    area?: string;
    country?: string;
    pincode?: string;
  };
  state?: string;
  gstNumber?: string;
  createdBy?: string;
  createdById?: string | null;
}

export interface CustomerListResponse {
  success: boolean;
  data: CustomerApiRecord[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface CustomerImportResult {
  success: boolean;
  message: string;
  total: number;
  imported: number;
  failed: number;
  errors: Array<{ row: number; message: string }>;
}

export interface CustomerSummary {
  total: number;
  active: number;
  inactive: number;
  newThisMonth: number;
}

export interface CustomerAnalytics {
  range: { start: string; end: string };
  kpis: {
    totalCustomers: number;
    totalChangePercent: number | null;
    leadingSector: {
      name: string;
      count: number;
      changePercent: number | null;
    } | null;
    leadingIndustryRevenue: { industry: string; revenue: number } | null;
    activeCustomers: number;
    inactiveCustomers: number;
  };
  charts: {
    sectorDistribution: Array<{ industry: string; count: number }>;
    topCustomers: Array<{ customer: string; revenue: number; marginPercent?: number }>;
    growthTrend: Array<{ month: string; label: string; customers: number }>;
    statusDistribution: Array<{ status: 'Active' | 'Inactive'; count: number }>;
    conversionOverview: {
      convertedLeads: number;
      directCustomers: number;
      convertedActivitiesAvailable: boolean;
    };
    leadAcquisitionSources: Array<{ source: string; count: number }>;
    marginAvailable: boolean;
  };
}

export async function fetchCustomerAnalytics(params: { startDate: string; endDate: string }) {
  const searchParams = new URLSearchParams(params);
  const response = await fetch(`${API_BASE_URL}/customers/analytics?${searchParams.toString()}`, {
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to load customer analytics');
  }
  const result = await response.json() as { success: boolean; data: CustomerAnalytics };
  return result.data;
}

export interface CustomerPayload {
  companyName: string;
  customerName: string;
  industry?: string;
  state?: string;
  gstNumber?: string;
  email: string;
  phone: string;
  status: 'Active' | 'Inactive';
  notes: string;
  createdBy?: string;
  accountType: string;
  contacts: Array<{
    contactType: string;
    name: string;
    email: string;
    phone: string;
    designation: string;
  }>;
  billToAddress: {
    addressLine1: string;
    area: string;
    country: string;
    state: string;
    city: string;
    pincode: string;
  };
  shipToSameAsBilling: boolean;
  shipToAddress: {
    addressLine1: string;
    area: string;
    country: string;
    state: string;
    city: string;
    pincode: string;
  };
  documents?: Array<{
    fileName: string;
    filePath: string;
    documentType: string;
    mimeType?: string;
    size?: number;
  }>;
}

export async function fetchCustomers(params: { search?: string; page?: number; limit?: number; status?: string; createdBy?: string; accountType?: string; createdDate?: string; fresh?: boolean } = {}) {
  const searchParams = new URLSearchParams();
  if (params.search) searchParams.set('search', params.search);
  if (params.page) searchParams.set('page', String(params.page));
  if (params.limit) searchParams.set('limit', String(params.limit));
  if (params.status && params.status !== 'all') searchParams.set('status', params.status);
  if (params.createdBy && params.createdBy !== 'all') searchParams.set('createdBy', params.createdBy);
  if (params.accountType && params.accountType !== 'all') searchParams.set('accountType', params.accountType);
  if (params.createdDate && params.createdDate !== 'all') searchParams.set('createdDate', params.createdDate);

  const cacheKey = `customers:${searchParams.toString()}`;
  const authHeaders = getAuthHeaders();
  if (params.fresh) {
    const response = await fetch(`${API_BASE_URL}/customers?${searchParams.toString()}`, {
      headers: authHeaders,
    });
    if (!response.ok) {
      const errorPayload = await response.json().catch(() => ({}));
      throw new Error(errorPayload.message || 'Failed to load customers');
    }
    return response.json() as Promise<CustomerListResponse>;
  }
  return getCachedResponse<CustomerListResponse>(cacheKey, async () => {
    const response = await fetch(`${API_BASE_URL}/customers?${searchParams.toString()}`, {
      headers: authHeaders,
    });
    if (!response.ok) {
      const errorPayload = await response.json().catch(() => ({}));
      throw new Error(errorPayload.message || 'Failed to load customers');
    }
    return response.json() as Promise<CustomerListResponse>;
  }, 30_000);
}

export async function fetchCustomerSummary() {
  const response = await fetch(`${API_BASE_URL}/customers/summary`, {
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to load customer summary');
  }
  const result = await response.json() as { success: boolean; data: CustomerSummary };
  return result.data;
}

export async function fetchCustomerById(id: string) {
  const response = await fetch(`${API_BASE_URL}/customers/${id}`, {
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to load customer');
  }
  return response.json();
}

export async function createCustomer(payload: CustomerPayload, files: File[] = []) {
  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      formData.append(key, JSON.stringify(value));
      return;
    }
    if (typeof value === 'object') {
      formData.append(key, JSON.stringify(value));
      return;
    }
    formData.append(key, String(value));
  });

  files.forEach((file) => formData.append('documents', file));

  const response = await fetch(`${API_BASE_URL}/customers`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: formData,
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to create customer');
  }
  clearApiCache();
  return response.json();
}

export async function importCustomers(file: File): Promise<CustomerImportResult> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch(`${API_BASE_URL}/customers/import`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: formData,
  });
  const result = await response.json().catch(() => ({})) as Partial<CustomerImportResult> & { message?: string };
  if (!response.ok) {
    throw new Error(result.message || 'Unable to import customers.');
  }
  clearApiCache();
  return result as CustomerImportResult;
}

export async function updateCustomer(id: string, payload: CustomerPayload, files: File[] = []) {
  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) {
      formData.append(key, JSON.stringify(value));
      return;
    }
    if (typeof value === 'object') {
      formData.append(key, JSON.stringify(value));
      return;
    }
    formData.append(key, String(value));
  });

  files.forEach((file) => formData.append('documents', file));

  const response = await fetch(`${API_BASE_URL}/customers/${id}`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: formData,
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to update customer');
  }
  clearApiCache();
  return response.json();
}

export async function deleteCustomer(id: string) {
  const response = await fetch(`${API_BASE_URL}/customers/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to delete customer');
  }
  clearApiCache();
  return response.json();
}

export async function fetchCountries() {
  const response = await axios.get(`${API_BASE_URL}/locations/countries`);
  return response.data?.data ?? [];
}

export async function fetchStates(country: string) {
  const response = await axios.get(`${API_BASE_URL}/locations/states/${encodeURIComponent(country)}`);
  return response.data?.data ?? [];
}

export async function fetchCities(state: string) {
  const response = await axios.get(`${API_BASE_URL}/locations/cities/${encodeURIComponent(state)}`);
  return response.data?.data ?? [];
}

export async function fetchAreas(city: string) {
  const response = await axios.get(`${API_BASE_URL}/locations/areas/${encodeURIComponent(city)}`);
  return response.data?.data ?? [];
}

export async function fetchPincodes(area: string) {
  const response = await axios.get(`${API_BASE_URL}/locations/pincodes/${encodeURIComponent(area)}`);
  return response.data?.data ?? [];
}
