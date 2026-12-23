import { Capacitor } from '@capacitor/core';
import { getScopedKey, loadFromStorage, saveToStorage } from './storage';

export interface PendingSyncMutation {
  id: string;
  entity: string;
  payloadId: string;
  createdAt: string;
}

export interface SyncStatusBadgeInfo {
  label: string;
  isOffline: boolean;
  pendingCount: number;
  isSyncing: boolean;
}

export const SYNC_QUEUE_UPDATED_EVENT = 'upvc-sync-queue-updated';
const SYNC_QUEUE_KEY = 'upvc_offline_sync_queue_v1';

function emitSyncQueueUpdated(userId?: string | null, items?: PendingSyncMutation[]): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(
      new CustomEvent(SYNC_QUEUE_UPDATED_EVENT, {
        detail: { userId: userId ?? null, count: items?.length ?? 0 },
      })
    );
  } catch {
    // Ignore dispatch errors in restricted contexts
  }
}

export function loadPendingSyncQueue(userId?: string | null): PendingSyncMutation[] {
  return loadFromStorage<PendingSyncMutation[]>(getScopedKey(SYNC_QUEUE_KEY, userId), []);
}

export function enqueueSyncMutation(
  entity: string,
  payloadId: string,
  userId?: string | null
): PendingSyncMutation[] {
  const existing = loadPendingSyncQueue(userId);
  const filtered = existing.filter((m) => !(m.entity === entity && m.payloadId === payloadId));
  const next = [
    ...filtered,
    {
      id: `sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      entity,
      payloadId,
      createdAt: new Date().toISOString(),
    },
  ].slice(-100);
  saveToStorage(getScopedKey(SYNC_QUEUE_KEY, userId), next);
  emitSyncQueueUpdated(userId, next);
  return next;
}

export function clearSyncMutation(entity: string, payloadId: string, userId?: string | null): PendingSyncMutation[] {
  const existing = loadPendingSyncQueue(userId);
  const next = existing.filter((m) => !(m.entity === entity && m.payloadId === payloadId));
  saveToStorage(getScopedKey(SYNC_QUEUE_KEY, userId), next);
  emitSyncQueueUpdated(userId, next);
  return next;
}

/**
 * Formats the Header offline sync status pill text deterministically.
 */
export function describeSyncStatus(
  isOnline: boolean,
  pending: PendingSyncMutation[],
  isSyncing = false,
  language: 'en' | 'hi' = 'en'
): SyncStatusBadgeInfo {
  const pendingCount = pending.length;
  if (isSyncing && pendingCount > 0) {
    return {
      label: language === 'hi' ? `सिंक हो रहा है (${pendingCount})...` : `Syncing (${pendingCount})...`,
      isOffline: !isOnline,
      pendingCount,
      isSyncing: true,
    };
  }

  if (!isOnline) {
    if (pendingCount === 0) {
      return {
        label: language === 'hi' ? 'ऑफ़लाइन' : 'Offline',
        isOffline: true,
        pendingCount: 0,
        isSyncing: false,
      };
    }
    const allQuotes = pending.every((m) => m.entity === 'quotation');
    const noun = allQuotes
      ? pendingCount === 1
        ? 'quote'
        : 'quotes'
      : pendingCount === 1
      ? 'item'
      : 'items';
    return {
      label:
        language === 'hi'
          ? `ऑफ़लाइन — ${pendingCount} कतार में`
          : `Offline — ${pendingCount} ${noun} queued`,
      isOffline: true,
      pendingCount,
      isSyncing: false,
    };
  }

  if (pendingCount > 0) {
    return {
      label: language === 'hi' ? `${pendingCount} सिंक बाकी` : `${pendingCount} queued`,
      isOffline: false,
      pendingCount,
      isSyncing: false,
    };
  }

  return {
    label: language === 'hi' ? 'सिंक्ड' : 'Synced',
    isOffline: false,
    pendingCount: 0,
    isSyncing: false,
  };
}

/**
 * Monitors device connectivity using Capacitor Network on native Android/iOS
 * and browser online/offline events on web, triggering queue flush when back online.
 */
export function createNetworkFlushMonitor(
  onStatusChange: (connected: boolean) => void,
  onReconnectFlush: () => void | Promise<void>
): () => void {
  let disposed = false;
  let capHandle: { remove: () => Promise<void> } | null = null;
  let wasConnected = typeof navigator !== 'undefined' ? navigator.onLine : true;

  const handleStatus = (connected: boolean) => {
    if (disposed) return;
    const regainedInternet = !wasConnected && connected;
    wasConnected = connected;
    onStatusChange(connected);
    if (regainedInternet || connected) {
      void onReconnectFlush();
    }
  };

  const onWindowOnline = () => handleStatus(true);
  const onWindowOffline = () => {
    if (disposed) return;
    wasConnected = false;
    onStatusChange(false);
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', onWindowOnline);
    window.addEventListener('offline', onWindowOffline);
  }

  const initCapacitorNetwork = async () => {
    try {
      const { Network } = await import('@capacitor/network');
      if (disposed) return;
      const initial = await Network.getStatus();
      if (!disposed) {
        wasConnected = initial.connected;
        onStatusChange(initial.connected);
        if (initial.connected) {
          void onReconnectFlush();
        }
      }
      const handle = await Network.addListener('networkStatusChange', (status) => {
        if (disposed) return;
        const regained = !wasConnected && status.connected;
        wasConnected = status.connected;
        onStatusChange(status.connected);
        if (regained) {
          void onReconnectFlush();
        }
      });
      if (disposed) {
        await handle.remove();
      } else {
        capHandle = handle;
      }
    } catch {
      // Fallback to browser window online/offline listeners in headless or non-Capacitor contexts
      if (!disposed && Capacitor.isNativePlatform()) {
        console.warn('[Network] Failed to attach Capacitor Network listener.');
      }
    }
  };

  void initCapacitorNetwork();

  return () => {
    disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', onWindowOnline);
      window.removeEventListener('offline', onWindowOffline);
    }
    if (capHandle) {
      void capHandle.remove();
    }
  };
}
