import type { SyncOperation } from '../types';

/**
 * Stable key for serializing ops that touch the same row (CR-3).
 * Ops with the same key must run in queue order; different keys may run in parallel.
 */
export function getSyncEntityKey(operation: SyncOperation): string {
  const { table, data, id: queueId } = operation;
  const d = data as Record<string, unknown>;

  if (table === 'list_collaborators' && d.list_id != null && d.user_id != null && d.id == null) {
    return `${table}:${String(d.list_id)}:${String(d.user_id)}`;
  }

  if (d.id != null) {
    return `${table}:${String(d.id)}`;
  }

  if (table === 'ui_state' && d.user_id != null) {
    return `${table}:${String(d.user_id)}`;
  }

  if (d.list_id != null) {
    return `${table}:list:${String(d.list_id)}`;
  }

  if (d.user_id != null) {
    return `${table}:user:${String(d.user_id)}`;
  }

  return `${table}:op:${queueId}`;
}

/**
 * Split queue into entity groups, preserving enqueue order within each group
 * and the order of first appearance across groups.
 */
export function groupSyncQueueByEntity(queue: SyncOperation[]): SyncOperation[][] {
  const groups = new Map<string, SyncOperation[]>();
  const groupOrder: string[] = [];

  for (const op of queue) {
    const key = getSyncEntityKey(op);
    if (!groups.has(key)) {
      groups.set(key, []);
      groupOrder.push(key);
    }
    groups.get(key)!.push(op);
  }

  return groupOrder.map((key) => groups.get(key)!);
}
