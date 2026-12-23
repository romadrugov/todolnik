import type { SyncOperation } from '../../types';

/** Combine queue snapshots taken before and after a request, oldest operation first. */
export function mergeQueueSnapshots(...snapshots: SyncOperation[][]): SyncOperation[] {
  const byId = new Map(snapshots.flat().map((op) => [op.id, op]));
  return [...byId.values()].sort((a, b) => a.timestamp - b.timestamp);
}

/**
 * Apply queued edits to rows read from the server. A read can overtake the sync
 * queue (typically on reconnect), and showing its rows as they are would undo
 * edits that are still on their way.
 */
export function applyPendingOperations<T extends { id: string }>(
  rows: T[],
  operations: SyncOperation[],
  table: SyncOperation['table']
): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const { table: opTable, type, data } of operations) {
    if (opTable !== table || typeof data.id !== 'string') continue;
    const current = byId.get(data.id);
    if (type === 'delete') {
      byId.delete(data.id);
    } else if (type === 'update') {
      if (current) byId.set(data.id, { ...current, ...data });
    } else if (!current) {
      byId.set(data.id, data as unknown as T);
    }
  }
  return [...byId.values()];
}
