/**
 * Offline-First Local Database Storage Engine for uPVC Craft Pro
 * Handles persistent storage across browser sessions using user-scoped localStorage keys
 */

export const STORAGE_KEYS = {
  QUOTATIONS: 'upvc_craft_quotations',
  INVOICES: 'upvc_craft_invoices',
  PURCHASES: 'upvc_craft_purchases',
  CUSTOMERS: 'upvc_craft_customers',
  PROFILE: 'upvc_craft_profile',
  SETTINGS: 'upvc_craft_settings',
  RATE_SHEET: 'upvc_craft_rates',
  SIDEBAR: 'upvc_sidebar_collapsed',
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

export function loadFromStorage<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    const parsed = JSON.parse(raw);
    return parsed !== null && parsed !== undefined ? parsed : defaultValue;
  } catch (err) {
    console.warn(`[uPVC Storage] Failed to load key "${key}" from localStorage:`, err);
    return defaultValue;
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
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
      if (item) backup[k] = JSON.parse(item);
    } catch {}
  });
  return JSON.stringify(backup, null, 2);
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
