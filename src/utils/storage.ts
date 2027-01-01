/**
 * Offline-First Local Database Storage Engine for uPVC Craft Pro
 * Handles persistent storage across browser sessions using user-scoped localStorage keys
 */

export const STORAGE_KEYS = {
  QUOTATIONS: 'upvc_craft_quotations',
  INVOICES: 'upvc_craft_invoices',
  PURCHASES: 'upvc_craft_purchases',
  VENDORS: 'upvc_craft_vendors',
  RECEIPTS: 'upvc_craft_receipts',
  NOTES: 'upvc_craft_notes',
  AUDIT_LOGS: 'upvc_craft_audit_logs',
  CUSTOMERS: 'upvc_craft_customers',
  LEADS: 'upvc_craft_leads',
  PROFILE: 'upvc_craft_profile',
  SETTINGS: 'upvc_craft_settings',
  RATE_SHEET: 'upvc_craft_rates',
  CHALLANS: 'upvc_craft_challans',
  JOBS: 'upvc_craft_jobs',
  STOCK: 'upvc_craft_stock',
  STOCK_MOVEMENTS: 'upvc_craft_stock_movements',
  OFFCUTS: 'upvc_craft_offcuts',
  TICKETS: 'upvc_craft_tickets',
  EXPENSES: 'upvc_craft_expenses',
  BANK_TXNS: 'upvc_craft_bank_txns',
  SIDEBAR: 'upvc_sidebar_collapsed',
  WORKSPACE_MODE: 'upvc_workspace_mode',
} as const;

let activeStorageUserId: string | null = null;

export function setActiveStorageUser(userId: string | null): void {
  activeStorageUserId = userId;
}

export function getActiveStorageUser(): string | null {
  return activeStorageUserId;
}

export function getScopedKey(baseKey: string, userId?: string | null): string {
  const effectiveUser = userId !== undefined ? userId : activeStorageUserId;
  if (!effectiveUser || effectiveUser === 'demo-local') {
    // Keep 'demo-local' backward compatible with existing localStorage keys if desired,
    // or scope all non-empty user IDs cleanly. Using suffix for non-demo accounts preserves demo continuity.
    return baseKey;
  }
  return `${baseKey}__${effectiveUser}`;
}

import type { AppSettings, WorkspaceMode } from '../types';

/**
 * Removes sensitive GST/GSP/NIC credential fields so secrets are never persisted
 * in browser localStorage, database settings JSONB, or exported backup files.
 */
export function sanitizeAppSettingsForStorage(settings: AppSettings): AppSettings {
  if (!settings || typeof settings !== 'object') return settings;
  const rawGsp = settings.invoice?.ewayGsp;
  if (!rawGsp) return settings;
  const safeProvider = rawGsp.provider === 'custom' ? 'sandbox' : rawGsp.provider || 'sandbox';
  return {
    ...settings,
    invoice: {
      ...settings.invoice,
      ewayGsp: {
        enabled: Boolean(rawGsp.enabled),
        provider: safeProvider,
        environment: rawGsp.environment === 'production' ? 'production' : 'sandbox',
        defaultDistanceKm: Number(rawGsp.defaultDistanceKm) || 25,
      },
    },
  };
}

export function loadFromStorage<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    const parsed = JSON.parse(raw);
    if (parsed !== null && parsed !== undefined) {
      if (key === STORAGE_KEYS.SETTINGS || key.startsWith(`${STORAGE_KEYS.SETTINGS}__`)) {
        return sanitizeAppSettingsForStorage(parsed as AppSettings) as unknown as T;
      }
      return parsed;
    }
    return defaultValue;
  } catch (err) {
    console.warn(`[uPVC Storage] Failed to load key "${key}" from localStorage:`, err);
    return defaultValue;
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  try {
    const toStore =
      key === STORAGE_KEYS.SETTINGS || key.startsWith(`${STORAGE_KEYS.SETTINGS}__`)
        ? sanitizeAppSettingsForStorage(value as unknown as AppSettings)
        : value;
    localStorage.setItem(key, JSON.stringify(toStore));
  } catch (err) {
    console.error(`[uPVC Storage] Failed to persist key "${key}" to localStorage:`, err);
  }
}

export function removeFromStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch (err) {
    console.error(`[uPVC Storage] Failed to remove key "${key}":`, err);
  }
}

export const BACKUP_SCHEMA_VERSION = 2;

export interface PortableBackupEnvelope {
  schemaVersion: number;
  app: 'upvc-craft-pro';
  exportedAt: string;
  collections: Record<string, any>;
}

/**
 * Exports complete application database for active user as a versioned JSON backup string.
 */
export function exportDatabaseBackup(userId?: string | null): string {
  const collections: Record<string, any> = {};
  Object.values(STORAGE_KEYS).forEach((k) => {
    try {
      const scoped = getScopedKey(k, userId);
      const item = localStorage.getItem(scoped);
      if (item) {
        const parsed = JSON.parse(item);
        collections[k] = k === STORAGE_KEYS.SETTINGS ? sanitizeAppSettingsForStorage(parsed) : parsed;
      }
    } catch {}
  });
  const envelope: PortableBackupEnvelope = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    app: 'upvc-craft-pro',
    exportedAt: new Date().toISOString(),
    collections,
  };
  return JSON.stringify(envelope, null, 2);
}

/**
 * Validates and restores a JSON database backup (supports both v2 versioned envelope
 * and legacy v1 flat objects). In `merge` mode, array collections merge by `id` without
 * wiping existing records.
 */
export function restoreDatabaseBackup(
  jsonText: string,
  userId?: string | null,
  options?: { mode?: 'replace' | 'merge' }
): { success: boolean; restoredKeys: string[]; schemaVersion?: number; error?: string } {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { success: false, restoredKeys: [], error: 'Invalid backup file format (expected JSON object).' };
    }

    const isV2 =
      parsed.app === 'upvc-craft-pro' &&
      typeof parsed.schemaVersion === 'number' &&
      parsed.collections &&
      typeof parsed.collections === 'object' &&
      !Array.isArray(parsed.collections);

    const schemaVersion = isV2 ? parsed.schemaVersion : 1;
    const sourceCollections: Record<string, any> = isV2 ? parsed.collections : parsed;
    const mode = options?.mode || 'replace';

    const validKeys = new Set<string>(Object.values(STORAGE_KEYS));
    const restoredKeys: string[] = [];

    Object.entries(sourceCollections).forEach(([k, val]) => {
      if (!validKeys.has(k) || val === undefined) return;
      const scoped = getScopedKey(k, userId);
      const safeVal = k === STORAGE_KEYS.SETTINGS ? sanitizeAppSettingsForStorage(val) : val;

      if (mode === 'merge' && Array.isArray(safeVal)) {
        const existingRaw = localStorage.getItem(scoped);
        let existingArr: any[] = [];
        try {
          const parsedExisting = existingRaw ? JSON.parse(existingRaw) : [];
          if (Array.isArray(parsedExisting)) existingArr = parsedExisting;
        } catch {}

        const byId = new Map<string, any>();
        const unkeyed: any[] = [];
        existingArr.forEach((item) => {
          if (item && typeof item === 'object' && item.id) byId.set(String(item.id), item);
          else unkeyed.push(item);
        });
        safeVal.forEach((item) => {
          if (item && typeof item === 'object' && item.id) byId.set(String(item.id), item);
          else unkeyed.push(item);
        });
        localStorage.setItem(scoped, JSON.stringify([...byId.values(), ...unkeyed]));
      } else {
        localStorage.setItem(scoped, JSON.stringify(safeVal));
      }
      restoredKeys.push(k);
    });

    if (restoredKeys.length === 0) {
      return { success: false, restoredKeys: [], error: 'Backup JSON did not contain recognizable app collections.' };
    }
    return { success: true, restoredKeys, schemaVersion };
  } catch {
    return { success: false, restoredKeys: [], error: 'The selected file is not a valid backup file.' };
  }
}

export function getStoredWorkspaceMode(userId?: string | null): WorkspaceMode | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(getScopedKey(STORAGE_KEYS.WORKSPACE_MODE, userId));
    if (!raw) return null;
    let val: unknown = raw;
    if (raw.startsWith('"')) {
      try {
        val = JSON.parse(raw);
      } catch {
        val = raw;
      }
    }
    return val === 'quick' || val === 'pro' ? val : null;
  } catch {
    return null;
  }
}

export function setStoredWorkspaceMode(mode: WorkspaceMode, userId?: string | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(getScopedKey(STORAGE_KEYS.WORKSPACE_MODE, userId), JSON.stringify(mode));
  } catch (err) {
    console.error('[uPVC Storage] Failed to persist workspace mode:', err);
  }
}

/**
 * Resets the active user's application database back to factory/clean state
 */
export function clearAllStorageData(userId?: string | null): void {
  Object.values(STORAGE_KEYS).forEach((k) => {
    try {
      localStorage.removeItem(getScopedKey(k, userId));
    } catch {}
  });
}
