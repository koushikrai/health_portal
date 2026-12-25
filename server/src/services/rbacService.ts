import { SettingsRepository } from '../repositories/settingsRepository';

export type RbacRole = 'HR' | 'REQUESTER' | 'CENTRAL' | 'CLINIC' | 'FINANCE' | 'ADMIN';

export interface RbacModuleDef {
  id: string;
  label: string;
  description: string;
}

export interface RbacMatrixState {
  matrix: Record<string, Record<RbacRole, boolean>>;
  updatedAt: string;
  updatedBy: string;
}

const CONFIG_KEY = 'CONFIG_RBAC_MATRIX';

export const RBAC_MODULES: RbacModuleDef[] = [
  { id: 'dashboard', label: 'Executive KPI Dashboard', description: 'Role-specific KPI telemetry and operational dashboards' },
  { id: 'intake', label: 'New Request & Pre-Booking', description: 'Single employee intake, bulk Excel/CSV upload, and advance slot booking' },
  { id: 'slots', label: 'Slot Allocation Queue', description: 'Clinic quota splitting and booked slot workforce assignment' },
  { id: 'requests', label: 'Requests Queue & Triage', description: 'Unified medical certificate request tracking and clinic dispatch' },
  { id: 'reports', label: 'Medical Clearance Library', description: 'Workforce clearance status, cards, and certificate archive' },
  { id: 'report-updates', label: 'Report Updates (HR)', description: 'Completed batch and employee-wise clearance report updates' },
  { id: 'clinic', label: 'Clinic Portal & Outcomes', description: 'Clinic examination queue, fitness entry, and PDF report uploads' },
  { id: 'finance', label: 'Invoice Clearance & 3-Way Match', description: 'Clinic invoice audit, SES issuance, and billing clearance' },
  { id: 'rates', label: 'Rates & Wage Bands', description: 'Contracted clinic rate cards and workforce wage tier bands' },
  { id: 'suppliers', label: 'Clinics & Contracts', description: 'Accredited medical centers directory and SAP contract overview' },
  { id: 'employees', label: 'Employee Master Database', description: 'Central employee directory CRUD and bulk Excel/CSV import' },
  { id: 'locations', label: 'KSA Locations Management', description: 'Dynamic Eastern/Western KSA work regions and sites' },
  { id: 'audit', label: 'System Audit Log', description: 'Immutable security and regulatory activity audit trail' },
  { id: 'admin', label: 'Administration & User IAM', description: 'User accounts, roles, clinics, RBAC matrix, and slot governance' }
];

export const DEFAULT_RBAC_MATRIX: Record<string, Record<RbacRole, boolean>> = {
  dashboard:        { HR: true,  REQUESTER: true,  CENTRAL: true,  CLINIC: false, FINANCE: true,  ADMIN: true },
  intake:           { HR: true,  REQUESTER: true,  CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
  slots:            { HR: true,  REQUESTER: false, CENTRAL: true,  CLINIC: false, FINANCE: false, ADMIN: true },
  requests:         { HR: false, REQUESTER: true,  CENTRAL: true,  CLINIC: false, FINANCE: false, ADMIN: true },
  reports:          { HR: false, REQUESTER: true,  CENTRAL: true,  CLINIC: false, FINANCE: false, ADMIN: true },
  'report-updates': { HR: true,  REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
  clinic:           { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: true,  FINANCE: false, ADMIN: true },
  finance:          { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: true,  ADMIN: true },
  rates:            { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
  suppliers:        { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
  employees:        { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
  locations:        { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
  audit:            { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
  admin:            { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true }
};

function cloneDefaults(): Record<string, Record<RbacRole, boolean>> {
  const out: Record<string, Record<RbacRole, boolean>> = {};
  for (const mod of RBAC_MODULES) {
    out[mod.id] = { ...DEFAULT_RBAC_MATRIX[mod.id], ADMIN: true };
  }
  return out;
}

let cachedState: RbacMatrixState = {
  matrix: cloneDefaults(),
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Default'
};

function persistToDb(state: RbacMatrixState): void {
  SettingsRepository.saveJsonConfig(CONFIG_KEY, state, state.updatedBy).catch((err) => {
    console.error('[RbacService] Failed to persist RBAC matrix to PostgreSQL:', err?.message || err);
  });
}

export class RbacService {
  static async hydrateFromDb(): Promise<void> {
    try {
      const saved = await SettingsRepository.getJsonConfig<RbacMatrixState>(CONFIG_KEY);
      if (saved?.matrix && typeof saved.matrix === 'object') {
        const merged = cloneDefaults();
        for (const mod of RBAC_MODULES) {
          if (saved.matrix[mod.id]) {
            merged[mod.id] = {
              HR: Boolean(saved.matrix[mod.id].HR),
              REQUESTER: Boolean(saved.matrix[mod.id].REQUESTER),
              CENTRAL: Boolean(saved.matrix[mod.id].CENTRAL),
              CLINIC: Boolean(saved.matrix[mod.id].CLINIC),
              FINANCE: Boolean(saved.matrix[mod.id].FINANCE),
              ADMIN: true
            };
          }
        }
        cachedState = {
          matrix: merged,
          updatedAt: saved.updatedAt || new Date().toISOString(),
          updatedBy: saved.updatedBy || 'System Administrator'
        };
      } else {
        await SettingsRepository.saveJsonConfig(CONFIG_KEY, cachedState, 'System Default');
      }
    } catch (err: any) {
      console.warn('[RbacService] DB hydration fallback to defaults:', err?.message || err);
    }
  }

  static getMatrix(): RbacMatrixState & { modules: RbacModuleDef[] } {
    return { ...cachedState, modules: RBAC_MODULES };
  }

  static updateMatrix(
    incoming: Record<string, Partial<Record<RbacRole, boolean>>>,
    updatedBy: string
  ): RbacMatrixState & { modules: RbacModuleDef[] } {
    const nextMatrix = { ...cachedState.matrix };

    for (const mod of RBAC_MODULES) {
      if (incoming[mod.id]) {
        nextMatrix[mod.id] = {
          HR: incoming[mod.id].HR !== undefined ? Boolean(incoming[mod.id].HR) : cachedState.matrix[mod.id].HR,
          REQUESTER: incoming[mod.id].REQUESTER !== undefined ? Boolean(incoming[mod.id].REQUESTER) : cachedState.matrix[mod.id].REQUESTER,
          CENTRAL: incoming[mod.id].CENTRAL !== undefined ? Boolean(incoming[mod.id].CENTRAL) : cachedState.matrix[mod.id].CENTRAL,
          CLINIC: incoming[mod.id].CLINIC !== undefined ? Boolean(incoming[mod.id].CLINIC) : cachedState.matrix[mod.id].CLINIC,
          FINANCE: incoming[mod.id].FINANCE !== undefined ? Boolean(incoming[mod.id].FINANCE) : cachedState.matrix[mod.id].FINANCE,
          ADMIN: true
        };
      }
    }

    cachedState = {
      matrix: nextMatrix,
      updatedAt: new Date().toISOString(),
      updatedBy
    };

    persistToDb(cachedState);
    return { ...cachedState, modules: RBAC_MODULES };
  }

  static resetDefaults(updatedBy: string): RbacMatrixState & { modules: RbacModuleDef[] } {
    cachedState = {
      matrix: cloneDefaults(),
      updatedAt: new Date().toISOString(),
      updatedBy
    };
    persistToDb(cachedState);
    return { ...cachedState, modules: RBAC_MODULES };
  }
}
