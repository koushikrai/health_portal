"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RbacService = exports.DEFAULT_RBAC_MATRIX = exports.RBAC_MODULES = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
exports.RBAC_MODULES = [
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
exports.DEFAULT_RBAC_MATRIX = {
    dashboard: { HR: true, REQUESTER: true, CENTRAL: true, CLINIC: false, FINANCE: true, ADMIN: true },
    intake: { HR: true, REQUESTER: true, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
    slots: { HR: true, REQUESTER: false, CENTRAL: true, CLINIC: false, FINANCE: false, ADMIN: true },
    requests: { HR: false, REQUESTER: true, CENTRAL: true, CLINIC: false, FINANCE: false, ADMIN: true },
    reports: { HR: false, REQUESTER: true, CENTRAL: true, CLINIC: false, FINANCE: false, ADMIN: true },
    'report-updates': { HR: true, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
    clinic: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: true, FINANCE: false, ADMIN: true },
    finance: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: true, ADMIN: true },
    rates: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
    suppliers: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
    employees: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
    locations: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
    audit: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true },
    admin: { HR: false, REQUESTER: false, CENTRAL: false, CLINIC: false, FINANCE: false, ADMIN: true }
};
const DATA_DIR = path_1.default.resolve(process.cwd(), 'data');
const RBAC_FILE = path_1.default.join(DATA_DIR, 'rbac_matrix.json');
function cloneDefaults() {
    const out = {};
    for (const mod of exports.RBAC_MODULES) {
        out[mod.id] = { ...exports.DEFAULT_RBAC_MATRIX[mod.id], ADMIN: true };
    }
    return out;
}
function readState() {
    try {
        if (!fs_1.default.existsSync(DATA_DIR)) {
            fs_1.default.mkdirSync(DATA_DIR, { recursive: true });
        }
        if (!fs_1.default.existsSync(RBAC_FILE)) {
            const initial = {
                matrix: cloneDefaults(),
                updatedAt: new Date().toISOString(),
                updatedBy: 'System Default'
            };
            fs_1.default.writeFileSync(RBAC_FILE, JSON.stringify(initial, null, 2), 'utf-8');
            return initial;
        }
        const parsed = JSON.parse(fs_1.default.readFileSync(RBAC_FILE, 'utf-8'));
        const merged = cloneDefaults();
        if (parsed?.matrix && typeof parsed.matrix === 'object') {
            for (const mod of exports.RBAC_MODULES) {
                if (parsed.matrix[mod.id]) {
                    merged[mod.id] = {
                        HR: Boolean(parsed.matrix[mod.id].HR),
                        REQUESTER: Boolean(parsed.matrix[mod.id].REQUESTER),
                        CENTRAL: Boolean(parsed.matrix[mod.id].CENTRAL),
                        CLINIC: Boolean(parsed.matrix[mod.id].CLINIC),
                        FINANCE: Boolean(parsed.matrix[mod.id].FINANCE),
                        ADMIN: true // Admin always retains full access to prevent lockout
                    };
                }
            }
        }
        return {
            matrix: merged,
            updatedAt: parsed?.updatedAt || new Date().toISOString(),
            updatedBy: parsed?.updatedBy || 'System Administrator'
        };
    }
    catch (err) {
        console.error('Error reading rbac_matrix.json, falling back to defaults:', err);
        return {
            matrix: cloneDefaults(),
            updatedAt: new Date().toISOString(),
            updatedBy: 'System Default'
        };
    }
}
class RbacService {
    static getMatrix() {
        const state = readState();
        return { ...state, modules: exports.RBAC_MODULES };
    }
    static updateMatrix(incoming, updatedBy) {
        const current = readState();
        const nextMatrix = { ...current.matrix };
        for (const mod of exports.RBAC_MODULES) {
            if (incoming[mod.id]) {
                nextMatrix[mod.id] = {
                    HR: incoming[mod.id].HR !== undefined ? Boolean(incoming[mod.id].HR) : current.matrix[mod.id].HR,
                    REQUESTER: incoming[mod.id].REQUESTER !== undefined ? Boolean(incoming[mod.id].REQUESTER) : current.matrix[mod.id].REQUESTER,
                    CENTRAL: incoming[mod.id].CENTRAL !== undefined ? Boolean(incoming[mod.id].CENTRAL) : current.matrix[mod.id].CENTRAL,
                    CLINIC: incoming[mod.id].CLINIC !== undefined ? Boolean(incoming[mod.id].CLINIC) : current.matrix[mod.id].CLINIC,
                    FINANCE: incoming[mod.id].FINANCE !== undefined ? Boolean(incoming[mod.id].FINANCE) : current.matrix[mod.id].FINANCE,
                    ADMIN: true // Always locked true
                };
            }
        }
        const nextState = {
            matrix: nextMatrix,
            updatedAt: new Date().toISOString(),
            updatedBy
        };
        if (!fs_1.default.existsSync(DATA_DIR)) {
            fs_1.default.mkdirSync(DATA_DIR, { recursive: true });
        }
        fs_1.default.writeFileSync(RBAC_FILE, JSON.stringify(nextState, null, 2), 'utf-8');
        return { ...nextState, modules: exports.RBAC_MODULES };
    }
    static resetDefaults(updatedBy) {
        const nextState = {
            matrix: cloneDefaults(),
            updatedAt: new Date().toISOString(),
            updatedBy
        };
        if (!fs_1.default.existsSync(DATA_DIR)) {
            fs_1.default.mkdirSync(DATA_DIR, { recursive: true });
        }
        fs_1.default.writeFileSync(RBAC_FILE, JSON.stringify(nextState, null, 2), 'utf-8');
        return { ...nextState, modules: exports.RBAC_MODULES };
    }
}
exports.RbacService = RbacService;
