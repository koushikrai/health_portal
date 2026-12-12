import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface LocationItem {
  id: string;
  name: string;
  region: string; // 'Eastern' | 'Western' | 'Central' | 'Northern' | 'Southern' | 'Other'
  code?: string;
  isActive: boolean;
  createdAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const LOCATIONS_FILE = path.join(DATA_DIR, 'locations.json');

const DEFAULT_LOCATIONS: LocationItem[] = [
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

function ensureFile(): LocationItem[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(LOCATIONS_FILE)) {
      fs.writeFileSync(LOCATIONS_FILE, JSON.stringify(DEFAULT_LOCATIONS, null, 2), 'utf-8');
      return [...DEFAULT_LOCATIONS];
    }
    const raw = fs.readFileSync(LOCATIONS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch (err) {
    console.error('Error reading locations.json, falling back to defaults:', err);
  }
  return [...DEFAULT_LOCATIONS];
}

function saveLocations(items: LocationItem[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LOCATIONS_FILE, JSON.stringify(items, null, 2), 'utf-8');
}

export class LocationService {
  static listLocations(includeInactive = false): LocationItem[] {
    const items = ensureFile();
    return includeInactive ? items : items.filter(l => l.isActive !== false);
  }

  static createLocation(payload: { name: string; region?: string; code?: string }): LocationItem {
    const name = (payload.name || '').trim();
    if (!name) {
      throw new Error('Location name is required');
    }

    const items = ensureFile();
    const duplicate = items.find(l => l.name.toLowerCase() === name.toLowerCase());
    if (duplicate) {
      throw new Error(`Location "${name}" already exists`);
    }

    const newItem: LocationItem = {
      id: `loc-${crypto.randomUUID().slice(0, 8)}`,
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

  static updateLocation(id: string, payload: { name?: string; region?: string; code?: string; isActive?: boolean }): LocationItem {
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

  static deleteLocation(id: string): LocationItem {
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
