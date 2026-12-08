import axios from 'axios';
import { getAuthHeaders } from './apiAuth';
import { clearApiCache, getCachedResponse } from './apiCache';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001/api';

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
  shipToAddress?: {
    addressLine1?: string;
    city?: string;
    state?: string;
    area?: string;
    country?: string;
    pincode?: string;
  };
  shipToSameAsBilling?: boolean;
  industry?: string;
  website?: string;
  assignedEmployees?: Array<{ employeeId?: string; employeeName?: string }>;
  assignmentHistory?: Array<{
    previousEmployees?: Array<{ employeeId?: string; employeeName?: string }>;
    assignedEmployees?: Array<{ employeeId?: string; employeeName?: string }>;
    assignedBy?: string;
    assignedAt?: string;
  }>;
  documents?: Array<{
    fileName?: string;
    filePath?: string;
    documentType?: string;
    uploadDate?: string;
  }>;
  state?: string;
  gstNumber?: string;
  createdBy?: string;
  createdById?: string;
}

export interface CustomerDuplicateCheckResponse {
  success: boolean;
  duplicate: boolean;
  message?: string;
  customer: CustomerApiRecord | null;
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

export interface CustomerDetailActivity {
  _id: string;
  activityId?: string;
  activityType?: string;
  customerName?: string;
  company?: string;
  contactPerson?: string;
  activityDate?: string;
  status?: string;
  assignedUser?: string;
  customerRequirements?: string;
  customerRemarks?: string;
  response?: string;
}

export interface CustomerDetailLead {
  _id: string;
  leadId?: string;
  quotationId?: string;
  companyName?: string;
  leadStatus?: string;
  assignedTo?: string;
  createdDate?: string;
  quotationType?: string;
  quotationDetails?: { value?: string | number; revenue?: string | number; stage?: string };
  notes?: Array<{ message?: string; createdBy?: string; createdAt?: string }>;
}

export interface CustomerDetailOPF {
  _id: string;
  opfNo?: string;
  quotationNumber?: string;
  createdDate?: string;
  createdAt?: string;
  approvalStatus?: string;
  customerName?: string;
  product?: string;
  revenue?: number;
  margin?: number;
  quantity?: number;
  unitPrice?: number;
  vendorPrice?: number;
  serviceCost?: number;
  freightCost?: number;
}

export interface CustomerDetailsResponse {
  success: boolean;
  data: {
    customer: CustomerApiRecord;
    activities: CustomerDetailActivity[];
    funnels: CustomerDetailLead[];
    quotations: CustomerDetailLead[];
    opfs: CustomerDetailOPF[];
    notes: Array<{ message?: string; createdBy?: string; createdAt?: string; source?: string }>;
    topProducts: Array<{ product: string; deals: number }>;
    permissions: { activities: boolean; funnels: boolean; quotations: boolean; opf: boolean };
    statistics: {
      activities: number;
      funnels: number;
      quotations: number;
      opfs: number;
      revenue: number;
      margin: number;
      marginAmount: number;
      lastContact: string | null;
      lastDeal: string | null;
      topProduct: string;
      closedDeals: number;
      dealConversion: number;
    };
  };
}

export interface CustomerPayload {
  companyName: string;
  customerName: string;
  gstNumber?: string;
  state?: string;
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

export async function checkCustomerDuplicate(payload: CustomerPayload): Promise<CustomerDuplicateCheckResponse> {
  const response = await fetch(`${API_BASE_URL}/customers/check-duplicate`, {
    method: 'PUT',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      companyName: payload.companyName,
      customerName: payload.customerName,
      gstNumber: payload.gstNumber,
      email: payload.email,
      phone: payload.phone,
      contacts: payload.contacts,
    }),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Unable to validate this customer.');
  }
  return response.json() as Promise<CustomerDuplicateCheckResponse>;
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

export async function fetchCustomerDetails(id: string): Promise<CustomerDetailsResponse> {
  const response = await fetch(`${API_BASE_URL}/customers/${encodeURIComponent(id)}/details`, {
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to load customer details');
  }
  return response.json() as Promise<CustomerDetailsResponse>;
}

export async function updateCustomerNotes(id: string, notes: string) {
  const response = await fetch(`${API_BASE_URL}/customers/${encodeURIComponent(id)}/notes`, {
    method: 'PATCH',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes }),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to update customer notes');
  }
  return response.json() as Promise<{ success: boolean; data: { notes: string } }>;
}

export interface AssignableEmployee {
  id: string;
  name: string;
  email?: string;
}

export async function fetchAssignableEmployees(): Promise<AssignableEmployee[]> {
  const response = await fetch(`${API_BASE_URL}/customer-mapping/employees`, {
    headers: getAuthHeaders(),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to load employees');
  }
  const result = await response.json() as { data?: AssignableEmployee[] };
  return result.data || [];
}

export async function assignCustomer(id: string, employeeIds: string[]) {
  const response = await fetch(`${API_BASE_URL}/customer-mapping/assign`, {
    method: 'PUT',
    headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerIds: [id], employeeIds }),
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to assign customer');
  }
  return response.json();
}

export async function uploadCustomerDocuments(id: string, files: File[]) {
  const formData = new FormData();
  files.forEach((file) => formData.append('documents', file));
  const response = await fetch(`${API_BASE_URL}/customers/${encodeURIComponent(id)}/documents`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: formData,
  });
  if (!response.ok) {
    const errorPayload = await response.json().catch(() => ({}));
    throw new Error(errorPayload.message || 'Failed to upload customer documents');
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
    const error = new Error(errorPayload.message || 'Failed to create customer');
    Object.assign(error, { duplicateCustomer: errorPayload.duplicateCustomer });
    throw error;
  }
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
