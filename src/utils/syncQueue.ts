import { getScopedKey, loadFromStorage, saveToStorage } from './storage';

export interface PendingSyncMutation {
  id: string;
  entity: string;
  payloadId: string;
  createdAt: string;
}

const SYNC_QUEUE_KEY = 'upvc_offline_sync_queue_v1';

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
  return next;
}

export function clearSyncMutation(entity: string, payloadId: string, userId?: string | null): PendingSyncMutation[] {
  const existing = loadPendingSyncQueue(userId);
  const next = existing.filter((m) => !(m.entity === entity && m.payloadId === payloadId));
  saveToStorage(getScopedKey(SYNC_QUEUE_KEY, userId), next);
  return next;
}
