import axios from 'axios';

const rawBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const cleanBase = rawBase.replace(/\/+$/, '');
const API_BASE = cleanBase.endsWith('/api') ? cleanBase : `${cleanBase}/api`;

export const apiClient = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Interceptor to attach token
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('ecc_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Interceptor to catch 401 expired sessions
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('ecc_token');
      window.dispatchEvent(new CustomEvent('ecc_auth_expired'));
    }
    return Promise.reject(error);
  }
);

export const api = {
  // System Telemetry & Health
  getHealth: () => apiClient.get('/health'),

  // Auth
  login: (data: { email?: string; username?: string; password: string }) => apiClient.post('/auth/login', data),
  resetPassword: (data: { email?: string; username?: string; currentPassword: string; newPassword: string }) =>
    apiClient.post('/auth/reset-password', data),
  me: () => apiClient.get('/auth/me'),
  changePassword: (data: { currentPassword: string; newPassword: string }) =>
    apiClient.post('/auth/change-password', data),
  switchRole: (targetRole: string, vendorId?: string) => apiClient.post('/auth/switch-role', { targetRole, vendorId }),

  // Dashboard
  getMetrics: () => apiClient.get('/dashboard/metrics'),

  // Employees
  searchEmployees: (q: string = '', limit?: number, offset?: number) => {
    let url = `/employees/search?q=${encodeURIComponent(q)}`;
    if (limit) url += `&limit=${limit}`;
    if (offset) url += `&offset=${offset}`;
    return apiClient.get(url);
  },
  getEmployee: (id: string) => apiClient.get(`/employees/${id}`),
  checkEligibility: (id: string, testId: string) => apiClient.get(`/employees/${id}/eligibility?testId=${testId}`),

  // Master Data
  getDepartments: () => apiClient.get('/masters/departments'),
  getCostCenters: () => apiClient.get('/masters/cost-centers'),
  getLocations: () => apiClient.get('/masters/locations'),
  getRbacMatrix: () => apiClient.get('/masters/rbac'),
  getTests: () => apiClient.get('/masters/tests'),
  getClinics: () => apiClient.get('/masters/clinics'),
  getRates: () => apiClient.get('/masters/rates'),

  // Requests
  getRequests: (params?: { status?: string; vendorId?: string; search?: string }) => apiClient.get('/requests', { params }),
  getBatches: () => apiClient.get('/requests/batches'),
  createRequest: (data: any) => apiClient.post('/requests', data),
  bulkCreateRequests: (payload: any) => {
    const data = Array.isArray(payload) ? { requests: payload } : payload;
    return apiClient.post('/requests/bulk', data);
  },
  batchAssignRequests: (requestIds: string[], vendorId: string, apptDate?: string) => apiClient.patch('/requests/batch-assign', { requestIds, vendorId, apptDate }),
  scheduleAppointment: (id: string, apptDate: string, note?: string) => apiClient.patch(`/requests/${id}/schedule`, { apptDate, note }),
  updateRequest: (id: string, data: any) => apiClient.patch(`/requests/${id}`, data),
  cancelRequest: (id: string) => apiClient.patch(`/requests/${id}/cancel`),
  rejectRequest: (id: string, reason?: string) => apiClient.patch(`/requests/${id}/reject`, { reason }),

  // Reports & Workforce Clearance
  getReports: (params?: { result?: string; search?: string }) => apiClient.get('/reports', { params }),
  getWorkforceClearance: (params?: { search?: string; department?: string; status?: string; batchId?: string }) =>
    apiClient.get('/clearance/workforce', { params }),
  submitReportResult: (data: any) => apiClient.post('/reports', data),
  getCertificate: (id: string) => apiClient.get(`/reports/${id}/certificate`),
  getReportPdfBlob: (id: string) => apiClient.get(`/reports/${id}/file`, { responseType: 'blob' }),
  bulkDownloadReportPdfs: (params?: {
    vendorId?: string;
    department?: string;
    dateFrom?: string;
    dateTo?: string;
    result?: string;
    batchId?: string;
    search?: string;
    employeeIds?: string;
  }) => apiClient.get('/reports/bulk-download', { params, responseType: 'blob' }),
  uploadBatchReports: (formData: FormData) => apiClient.post('/reports/bulk-upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),

  // Invoices
  getInvoices: (params?: { status?: string; vendorId?: string }) => apiClient.get('/invoices', { params }),
  submitInvoice: (data: any) => apiClient.post('/invoices', data),
  auditInvoice: (id: string) => apiClient.get(`/invoices/${id}/audit`),
  clearInvoice: (id: string, data: { sesReference?: string; reviewNotes?: string }) => apiClient.post(`/invoices/${id}/clear`, data),
  rejectInvoice: (id: string, reason: string) => apiClient.post(`/invoices/${id}/reject`, { reason }),

  // Audit Logs
  getAuditLogs: () => apiClient.get('/audit-logs'),

  // Medical Slot Portal & Advance Pre-Booking
  getSlotQueue: (params?: { includeExpired?: boolean }) => apiClient.get('/slots/queue', { params }),
  createSlotRequest: (data: {
    title?: string;
    testId?: string;
    department?: string;
    plant?: string;
    requestedSlots: number;
    needByDate?: string;
    note?: string;
  }) => apiClient.post('/slots/request', data),
  allocateSlots: (id: string, data: { allocations: Record<string, number>; status?: string }) =>
    apiClient.post(`/slots/${id}/allocate`, data),
  getSlotsByClinic: () => apiClient.get('/slots/by-clinic'),
  getSlotsPriceComparison: () => apiClient.get('/slots/price-comparison'),

  // Slot Assignments (Single & Bulk Employee Allocation for HR)
  getSlotAssignments: (slotId: string) => apiClient.get(`/slots/${slotId}/assignments`),
  assignSingleToSlot: (slotId: string, data: {
    employeeNo?: string;
    employeeId?: string;
    name?: string;
    department?: string;
    vendorId?: string;
    apptDate?: string;
    note?: string;
    override?: boolean;
  }) => apiClient.post(`/slots/${slotId}/assign-single`, data),
  assignBulkToSlot: (slotId: string, data: {
    employees: Array<{ employeeNo?: string; id?: string; name?: string; department?: string }>;
    vendorId?: string;
    apptDate?: string;
    note?: string;
    override?: boolean;
    excludeDuplicates?: boolean;
  }) => apiClient.post(`/slots/${slotId}/assign-bulk`, data),
  unassignFromSlot: (slotId: string, requestId: string) =>
    apiClient.delete(`/slots/${slotId}/assignments/${requestId}`),

  // Master Administration & Governance
  admin: {
    getOverview: () => apiClient.get('/admin/overview'),
    getUsers: () => apiClient.get('/admin/users'),
    createUser: (data: any) => apiClient.post('/admin/users', data),
    bulkImportUsers: (users: any[]) => apiClient.post('/admin/users/bulk', { users }),
    updateUser: (id: string, data: any) => apiClient.patch(`/admin/users/${id}`, data),
    resetUserPassword: (id: string, newPassword: string) =>
      apiClient.post(`/admin/users/${id}/reset-password`, { newPassword }),
    deleteUser: (id: string) => apiClient.delete(`/admin/users/${id}`),
    createClinic: (data: any) => apiClient.post('/admin/clinics', data),
    bulkImportClinics: (clinics: any[]) => apiClient.post('/admin/clinics/bulk', { clinics }),
    updateClinic: (id: string, data: any) => apiClient.patch(`/admin/clinics/${id}`, data),
    deleteClinic: (id: string) => apiClient.delete(`/admin/clinics/${id}`),
    createContract: (data: any) => apiClient.post('/admin/contracts', data),
    addContractRate: (data: any) => apiClient.post('/admin/rates', data),
    deleteContractRate: (id: string) => apiClient.delete(`/admin/rates/${id}`),
    getSettings: () => apiClient.get('/admin/settings'),
    updateSettings: (data: any) => apiClient.patch('/admin/settings', data),
    expireSlot: (id: string) => apiClient.post(`/admin/slots/${id}/expire`),
    restoreSlot: (id: string) => apiClient.post(`/admin/slots/${id}/restore`),
    getLocations: () => apiClient.get('/admin/locations'),
    createLocation: (data: { name: string; region?: string; code?: string }) => apiClient.post('/admin/locations', data),
    updateLocation: (id: string, data: { name?: string; region?: string; code?: string; isActive?: boolean }) => apiClient.patch(`/admin/locations/${id}`, data),
    deleteLocation: (id: string) => apiClient.delete(`/admin/locations/${id}`),
    getEmployees: (params?: { q?: string; department?: string; status?: string; limit?: number; offset?: number }) =>
      apiClient.get('/admin/employees', { params }),
    createEmployee: (data: any) => apiClient.post('/admin/employees', data),
    updateEmployee: (id: string, data: any) => apiClient.patch(`/admin/employees/${id}`, data),
    deleteEmployee: (id: string) => apiClient.delete(`/admin/employees/${id}`),
    bulkImportEmployees: (employees: any[]) => apiClient.post('/admin/employees/bulk', { employees }),
    getRbacMatrix: () => apiClient.get('/admin/rbac'),
    updateRbacMatrix: (matrix: Record<string, Record<string, boolean>>) =>
      apiClient.put('/admin/rbac', { matrix }),
    resetRbacMatrix: () => apiClient.post('/admin/rbac/reset')
  }
};
