"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LocationService = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const crypto_1 = __importDefault(require("crypto"));
const DATA_DIR = path_1.default.resolve(process.cwd(), 'data');
const LOCATIONS_FILE = path_1.default.join(DATA_DIR, 'locations.json');
const DEFAULT_LOCATIONS = [
    {
        id: 'loc-eastern-ksa',
        name: 'Eastern Region (KSA — Jubail / Dammam / Khobar)',
        region: 'Eastern',
        code: 'KSA-EAST',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z'
    },
    {
        id: 'loc-western-ksa',
        name: 'Western Region (KSA — Yanbu / Jeddah / Rabigh)',
        region: 'Western',
        code: 'KSA-WEST',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z'
    }
];
function ensureFile() {
    try {
        if (!fs_1.default.existsSync(DATA_DIR)) {
            fs_1.default.mkdirSync(DATA_DIR, { recursive: true });
        }
        if (!fs_1.default.existsSync(LOCATIONS_FILE)) {
            fs_1.default.writeFileSync(LOCATIONS_FILE, JSON.stringify(DEFAULT_LOCATIONS, null, 2), 'utf-8');
            return [...DEFAULT_LOCATIONS];
        }
        const raw = fs_1.default.readFileSync(LOCATIONS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
            return parsed;
        }
    }
    catch (err) {
        console.error('Error reading locations.json, falling back to defaults:', err);
    }
    return [...DEFAULT_LOCATIONS];
}
function saveLocations(items) {
    if (!fs_1.default.existsSync(DATA_DIR)) {
        fs_1.default.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs_1.default.writeFileSync(LOCATIONS_FILE, JSON.stringify(items, null, 2), 'utf-8');
}
class LocationService {
    static listLocations(includeInactive = false) {
        const items = ensureFile();
        return includeInactive ? items : items.filter(l => l.isActive !== false);
    }
    static createLocation(payload) {
        const name = (payload.name || '').trim();
        if (!name) {
            throw new Error('Location name is required');
        }
        const items = ensureFile();
        const duplicate = items.find(l => l.name.toLowerCase() === name.toLowerCase());
        if (duplicate) {
            throw new Error(`Location "${name}" already exists`);
        }
        const newItem = {
            id: `loc-${crypto_1.default.randomUUID().slice(0, 8)}`,
            name,
            region: (payload.region || 'Eastern').trim() || 'Eastern',
            code: (payload.code || '').trim().toUpperCase() || undefined,
            isActive: true,
            createdAt: new Date().toISOString()
        };
        items.push(newItem);
        saveLocations(items);
        return newItem;
    }
    static updateLocation(id, payload) {
        const items = ensureFile();
        const idx = items.findIndex(l => l.id === id);
        if (idx === -1) {
            throw new Error('Location not found');
        }
        const nextName = payload.name !== undefined ? payload.name.trim() : items[idx].name;
        if (!nextName) {
            throw new Error('Location name cannot be empty');
        }
        const duplicate = items.find((l, i) => i !== idx && l.name.toLowerCase() === nextName.toLowerCase());
        if (duplicate) {
            throw new Error(`Location "${nextName}" already exists`);
        }
        items[idx] = {
            ...items[idx],
            name: nextName,
            region: payload.region !== undefined ? payload.region.trim() : items[idx].region,
            code: payload.code !== undefined ? (payload.code.trim().toUpperCase() || undefined) : items[idx].code,
            isActive: payload.isActive !== undefined ? payload.isActive : items[idx].isActive
        };
        saveLocations(items);
        return items[idx];
    }
    static deleteLocation(id) {
        const items = ensureFile();
        const idx = items.findIndex(l => l.id === id);
        if (idx === -1) {
            throw new Error('Location not found');
        }
        const [removed] = items.splice(idx, 1);
        saveLocations(items);
        return removed;
    }
}
exports.LocationService = LocationService;
