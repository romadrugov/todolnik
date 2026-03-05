/**
 * Registry of recently deleted items to prevent merge logic (visibility handler,
 * realtime missed-events) from re-adding them due to replication lag.
 *
 * When we optimistically delete a task/list/habit, the server might still return
 * it in loadUserData for a short time. We mark the ID as "pending deletion" so
 * merge logic filters it out instead of adding it back.
 */

export type PendingDeletionType = 'tasks' | 'lists' | 'habits';

const TTL_MS = 8000; // 8 seconds - enough for replication lag

interface Registry {
  tasks: Map<string, number>;
  lists: Map<string, number>;
  habits: Map<string, number>;
}

function createRegistry(): Registry {
  return {
    tasks: new Map(),
    lists: new Map(),
    habits: new Map(),
  };
}

let registry = createRegistry();

function getMap(type: PendingDeletionType): Map<string, number> {
  return registry[type];
}

/**
 * Mark an item as recently deleted. Merge logic will not re-add it.
 */
export function addPendingDeletion(type: PendingDeletionType, id: string): void {
  getMap(type).set(id, Date.now());
}

/**
 * Mark multiple items as recently deleted (e.g. when deleting a list with its tasks).
 */
export function addPendingDeletions(
  type: PendingDeletionType,
  ids: string[]
): void {
  const map = getMap(type);
  const now = Date.now();
  ids.forEach((id) => map.set(id, now));
}

/**
 * Check if an item was recently deleted and should not be re-added by merge.
 */
export function isPendingDeletion(type: PendingDeletionType, id: string): boolean {
  const map = getMap(type);
  const ts = map.get(id);
  if (ts === undefined) return false;
  if (Date.now() - ts > TTL_MS) {
    map.delete(id);
    return false;
  }
  return true;
}

/**
 * Filter an array of items, excluding those that are pending deletion.
 */
export function filterPendingDeletions<T extends { id: string }>(
  type: PendingDeletionType,
  items: T[]
): T[] {
  return items.filter((item) => !isPendingDeletion(type, item.id));
}
