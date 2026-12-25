import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().email('Valid email address is required').optional(),
  username: z.string().min(1, 'Email address is required').optional(),
  password: z.string().min(1, 'Password is required')
}).refine((data) => Boolean((data.email || data.username || '').trim()), {
  message: 'Email address is required',
  path: ['email']
});

export const switchRoleSchema = z.object({
  targetRole: z.enum(['ADMIN', 'HR', 'REQUESTER', 'CENTRAL', 'CLINIC', 'FINANCE']),
  vendorId: z.string().optional().nullable()
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128)
});

export const resetPasswordSchema = z.object({
  email: z.string().email('Valid email address is required').optional(),
  username: z.string().min(1, 'Email address is required').optional(),
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128)
}).refine((data) => Boolean((data.email || data.username || '').trim()), {
  message: 'Email address is required',
  path: ['email']
});

export const adminResetPasswordSchema = z.object({
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128)
});

export const createRequestSchema = z.object({
  employeeId: z.string().min(1, 'employeeId is required'),
  testId: z.string().min(1, 'testId is required'),
  employeeName: z.string().optional(),
  department: z.string().optional(),
  needByDate: z.string().optional().nullable(),
  note: z.any().optional(),
  batchId: z.string().optional()
});

export const bulkCreateItemSchema = z.object({
  employeeNo: z.string().optional(),
  employeeId: z.string().optional(),
  name: z.string().optional(),
  employeeName: z.string().optional(),
  department: z.string().optional(),
  testId: z.string().optional(),
  needByDate: z.string().optional().nullable(),
  note: z.any().optional()
});

export const bulkCreateRequestsSchema = z.object({
  requests: z.array(bulkCreateItemSchema).min(1, 'At least one request is required'),
  batchName: z.string().optional(),
  fileName: z.string().optional().nullable(),
  plant: z.string().optional()
});

export const batchAssignSchema = z.object({
  requestIds: z.array(z.string()).min(1, 'At least one requestId is required'),
  vendorId: z.string().min(1, 'vendorId is required'),
  apptDate: z.string().optional().nullable()
});

export const scheduleAppointmentSchema = z.object({
  apptDate: z.string().min(1, 'apptDate is required'),
  note: z.string().optional()
});

export const rejectRequestSchema = z.object({
  reason: z.string().optional()
});

export const updateRequestSchema = z.object({
  note: z.any().optional(),
  apptDate: z.string().optional().nullable(),
  status: z.enum(['WAITING', 'SUBMITTED', 'SCHEDULED', 'COMPLETED', 'CANCELLED', 'REJECTED']).optional(),
  department: z.string().optional(),
  vendorId: z.string().optional().nullable()
});

export const submitReportResultSchema = z.object({
  requestId: z.string().min(1, 'requestId is required'),
  result: z.enum([
    'FIT',
    'UNFIT',
    'FIT_WITH_RESTRICTION',
    'CONDITIONAL',
    'PENDING',
    'CONSULTATION_NEEDED',
    'ABSENT_NOT_ADDRESSED'
  ]),
  testDate: z.string().optional(),
  doctorName: z.string().optional(),
  remarks: z.any().optional(),
  fileUrl: z.string().optional()
});

export const submitInvoiceSchema = z.object({
  vendorId: z.string().optional(),
  invoiceNo: z.string().min(1, 'invoiceNo is required').optional(),
  invoiceNumber: z.string().min(1, 'invoiceNumber is required').optional(),
  requestIds: z.array(z.string()).min(1, 'At least one requestId is required'),
  fileUrl: z.string().optional(),
  totalAmount: z.number().optional()
}).refine(data => Boolean(data.invoiceNo || data.invoiceNumber), {
  message: 'invoiceNo is required',
  path: ['invoiceNo']
});

export const clearInvoiceSchema = z.object({
  sesReference: z.string().optional(),
  reviewNotes: z.string().optional()
});

export const rejectInvoiceSchema = z.object({
  reason: z.string().min(1, 'Rejection reason is required')
});

export const createUserSchema = z.object({
  username: z.string().min(2, 'Username must be at least 2 characters').max(80),
  name: z.string().min(2, 'Name must be at least 2 characters').max(120),
  role: z.enum(['ADMIN', 'HR', 'REQUESTER', 'CENTRAL', 'CLINIC', 'FINANCE']),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  vendorId: z.string().optional().nullable(),
  isActive: z.boolean().optional()
});

export const updateUserSchema = z.object({
  name: z.string().max(120).optional(),
  role: z.enum(['ADMIN', 'HR', 'REQUESTER', 'CENTRAL', 'CLINIC', 'FINANCE']).optional(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128).optional().or(z.literal('')),
  vendorId: z.string().optional().nullable(),
  isActive: z.boolean().optional()
});

export const createClinicSchema = z.object({
  code: z.string().min(2, 'Clinic code is required'),
  name: z.string().min(2, 'Clinic name is required'),
  city: z.string().optional(),
  sapVendorNo: z.string().optional().nullable(),
  crNumber: z.string().optional().nullable(),
  vatNumber: z.string().optional().nullable(),
  tier: z.string().optional(),
  saudization: z.coerce.number().optional(),
  notes: z.string().optional(),
  contractNo: z.string().optional(),
  paymentTerms: z.coerce.number().optional(),
  invoicingType: z.string().optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  contactPhone: z.string().optional()
});

export const updateClinicSchema = z.object({
  name: z.string().optional(),
  city: z.string().optional(),
  sapVendorNo: z.string().optional().nullable(),
  crNumber: z.string().optional().nullable(),
  vatNumber: z.string().optional().nullable(),
  tier: z.string().optional(),
  saudization: z.coerce.number().optional(),
  status: z.string().optional(),
  notes: z.string().optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  contactPhone: z.string().optional(),
  isActive: z.boolean().optional()
});

export const createContractSchema = z.object({
  vendorId: z.string().min(1, 'vendorId is required'),
  contractNo: z.string().min(1, 'contractNo is required'),
  quoteNo: z.string().optional().nullable(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  validFrom: z.string().optional(),
  validTo: z.string().optional(),
  invoicingType: z.string().optional(),
  paymentTerms: z.coerce.number().optional(),
  notes: z.any().optional(),
  status: z.string().optional()
});

export const addContractRateSchema = z.object({
  contractId: z.string().min(1, 'contractId is required'),
  testId: z.string().min(1, 'testId is required'),
  rate: z.coerce.number().positive('Rate must be positive'),
  includesVat: z.boolean().optional()
});

export const updateSettingsSchema = z.object({
  slotExpiryDays: z.coerce.number().int().positive().optional(),
  autoExpireSlots: z.boolean().optional(),
  slotExpiryBasis: z.enum(['CREATED_DATE', 'NEED_BY_DATE']).optional(),
  autoArchiveCompleted: z.boolean().optional()
});

export const createSlotRequestSchema = z.object({
  requestedSlots: z.coerce.number().int().positive('requestedSlots must be a positive integer'),
  title: z.string().optional(),
  testId: z.string().optional(),
  department: z.string().optional(),
  plant: z.string().optional(),
  needByDate: z.string().optional().nullable(),
  note: z.string().optional()
});

export const allocateSlotsSchema = z.object({
  allocations: z.record(z.string(), z.coerce.number().int().nonnegative()),
  status: z.string().optional()
});

export const assignSingleSlotSchema = z.object({
  employeeNo: z.string().optional(),
  employeeId: z.string().optional(),
  name: z.string().optional(),
  department: z.string().optional(),
  vendorId: z.string().optional(),
  apptDate: z.string().optional().nullable(),
  note: z.string().optional()
});

export const assignBulkSlotSchema = z.object({
  employees: z.array(z.object({
    employeeNo: z.string().optional(),
    id: z.string().optional(),
    name: z.string().optional(),
    department: z.string().optional()
  })).min(1, 'At least one employee is required'),
  vendorId: z.string().optional(),
  apptDate: z.string().optional().nullable(),
  note: z.string().optional()
});

export const createLocationSchema = z.object({
  name: z.string().min(2, 'Location name is required').max(160),
  region: z.string().max(40).optional(),
  code: z.string().max(32).optional()
});

export const updateLocationSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  region: z.string().max(40).optional(),
  code: z.string().max(32).optional(),
  isActive: z.boolean().optional()
});

const employeeFieldsSchema = z.object({
  employeeNo: z.string().min(1, 'SAP ID is required').max(40),
  name: z.string().min(1, 'Employee name is required').max(160),
  iqamaId: z.string().max(40).optional().nullable(),
  department: z.string().max(120).optional().nullable(),
  division: z.string().max(120).optional().nullable(),
  position: z.string().max(120).optional().nullable(),
  jobDesc: z.string().max(160).optional().nullable(),
  employeeGroup: z.string().max(60).optional().nullable(),
  nationality: z.string().max(80).optional().nullable(),
  gender: z.string().max(20).optional().nullable(),
  costCenter: z.string().max(40).optional().nullable(),
  costCenterDesc: z.string().max(160).optional().nullable(),
  status: z.string().max(40).optional()
});

export const createEmployeeSchema = employeeFieldsSchema;
export const updateEmployeeSchema = employeeFieldsSchema.partial();

export const bulkImportEmployeesSchema = z.object({
  employees: z.array(employeeFieldsSchema.partial()).min(1, 'At least one employee row is required').max(1000, 'Maximum 1000 employees per bulk import request')
});

export const bulkImportUsersSchema = z.object({
  users: z.array(z.object({
    email: z.string().optional(),
    username: z.string().optional(),
    name: z.string().optional(),
    role: z.string().optional(),
    password: z.string().optional(),
    clinicCode: z.string().optional().nullable(),
    vendorId: z.string().optional().nullable(),
    status: z.string().optional(),
    isActive: z.boolean().optional()
  })).min(1, 'At least one user row is required').max(500, 'Maximum 500 users per bulk import request')
});

export const bulkImportClinicsSchema = z.object({
  clinics: z.array(z.object({
    code: z.string().optional(),
    name: z.string().optional(),
    sapVendorNo: z.string().optional().nullable(),
    crNumber: z.string().optional().nullable(),
    vatNumber: z.string().optional().nullable(),
    tier: z.string().optional(),
    saudization: z.union([z.number(), z.string()]).optional(),
    contractNo: z.string().optional().nullable(),
    paymentTerms: z.union([z.number(), z.string()]).optional(),
    invoicingType: z.string().optional(),
    notes: z.string().optional()
  })).min(1, 'At least one clinic row is required').max(200, 'Maximum 200 clinics per bulk import request')
});
