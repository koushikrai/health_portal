import crypto from 'crypto';
import { SettingsRepository } from '../repositories/settingsRepository';

export interface LocationItem {
  id: string;
  name: string;
  region: string; // 'Eastern' | 'Western' | 'Central' | 'Northern' | 'Southern' | 'Other'
  code?: string;
  isActive: boolean;
  createdAt: string;
}

const CONFIG_KEY = 'CONFIG_LOCATIONS';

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

let cachedLocations: LocationItem[] = [...DEFAULT_LOCATIONS];

function persistToDb(items: LocationItem[]): void {
  SettingsRepository.saveJsonConfig(CONFIG_KEY, items, 'LocationService').catch((err) => {
    console.error('[LocationService] Failed to persist locations to PostgreSQL:', err?.message || err);
  });
}

export class LocationService {
  static async hydrateFromDb(): Promise<void> {
    try {
      const saved = await SettingsRepository.getJsonConfig<LocationItem[]>(CONFIG_KEY);
      if (Array.isArray(saved) && saved.length > 0) {
        cachedLocations = saved;
      } else {
        await SettingsRepository.saveJsonConfig(CONFIG_KEY, DEFAULT_LOCATIONS, 'System Default');
        cachedLocations = [...DEFAULT_LOCATIONS];
      }
    } catch (err: any) {
      console.warn('[LocationService] DB hydration fallback to defaults:', err?.message || err);
    }
  }

  static listLocations(includeInactive = false): LocationItem[] {
    return includeInactive ? [...cachedLocations] : cachedLocations.filter((l) => l.isActive !== false);
  }

  static createLocation(payload: { name: string; region?: string; code?: string }): LocationItem {
    const name = (payload.name || '').trim();
    if (!name) {
      throw new Error('Location name is required');
    }

    const duplicate = cachedLocations.find((l) => l.name.toLowerCase() === name.toLowerCase());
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

    cachedLocations = [...cachedLocations, newItem];
    persistToDb(cachedLocations);
    return newItem;
  }

  static updateLocation(
    id: string,
    payload: { name?: string; region?: string; code?: string; isActive?: boolean }
  ): LocationItem {
    const idx = cachedLocations.findIndex((l) => l.id === id);
    if (idx === -1) {
      throw new Error('Location not found');
    }

    const nextName = payload.name !== undefined ? payload.name.trim() : cachedLocations[idx].name;
    if (!nextName) {
      throw new Error('Location name cannot be empty');
    }

    const duplicate = cachedLocations.find((l, i) => i !== idx && l.name.toLowerCase() === nextName.toLowerCase());
    if (duplicate) {
      throw new Error(`Location "${nextName}" already exists`);
    }

    const updated: LocationItem = {
      ...cachedLocations[idx],
      name: nextName,
      region: payload.region !== undefined ? payload.region.trim() : cachedLocations[idx].region,
      code: payload.code !== undefined ? (payload.code.trim().toUpperCase() || undefined) : cachedLocations[idx].code,
      isActive: payload.isActive !== undefined ? payload.isActive : cachedLocations[idx].isActive
    };

    cachedLocations = cachedLocations.map((l, i) => (i === idx ? updated : l));
    persistToDb(cachedLocations);
    return updated;
  }

  static deleteLocation(id: string): LocationItem {
    const idx = cachedLocations.findIndex((l) => l.id === id);
    if (idx === -1) {
      throw new Error('Location not found');
    }
    const removed = cachedLocations[idx];
    cachedLocations = cachedLocations.filter((_, i) => i !== idx);
    persistToDb(cachedLocations);
    return removed;
  }
}
