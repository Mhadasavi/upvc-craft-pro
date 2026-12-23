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

/**
 * Exports complete application database for active user as a JSON string for backups
 */
export function exportDatabaseBackup(userId?: string | null): string {
  const backup: Record<string, any> = {};
  Object.values(STORAGE_KEYS).forEach((k) => {
    try {
      const scoped = getScopedKey(k, userId);
      const item = localStorage.getItem(scoped);
      if (item) {
        const parsed = JSON.parse(item);
        backup[k] = k === STORAGE_KEYS.SETTINGS ? sanitizeAppSettingsForStorage(parsed) : parsed;
      }
    } catch {}
  });
  return JSON.stringify(backup, null, 2);
}

/**
 * Restores a JSON database backup into the active user's localStorage keys.
 */
export function restoreDatabaseBackup(
  jsonText: string,
  userId?: string | null
): { success: boolean; restoredKeys: string[]; error?: string } {
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { success: false, restoredKeys: [], error: 'Invalid backup file format (expected JSON object).' };
    }
    const validKeys = new Set<string>(Object.values(STORAGE_KEYS));
    const restoredKeys: string[] = [];
    Object.entries(parsed).forEach(([k, val]) => {
      if (validKeys.has(k) && val !== undefined) {
        localStorage.setItem(getScopedKey(k, userId), JSON.stringify(val));
        restoredKeys.push(k);
      }
    });
    if (restoredKeys.length === 0) {
      return { success: false, restoredKeys: [], error: 'Backup JSON did not contain recognizable app collections.' };
    }
    return { success: true, restoredKeys };
  } catch (err: any) {
    return { success: false, restoredKeys: [], error: err?.message || 'Failed to parse backup JSON file.' };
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
