import { describe, expect, it } from 'vitest';
import type { SyncOperation } from '../types';
import { getSyncEntityKey, groupSyncQueueByEntity } from './syncQueueGrouping';

const op = (overrides: Partial<SyncOperation> & Pick<SyncOperation, 'type' | 'table' | 'data'>): SyncOperation => ({
  id: overrides.id ?? crypto.randomUUID(),
  timestamp: overrides.timestamp ?? Date.now(),
  retries: overrides.retries ?? 0,
  type: overrides.type,
  table: overrides.table,
  data: overrides.data,
});

describe('getSyncEntityKey', () => {
  it('uses table:id for row-scoped ops', () => {
    expect(
      getSyncEntityKey(
        op({ type: 'update', table: 'tasks', data: { id: 'task-1', title: 'A' } })
      )
    ).toBe('tasks:task-1');
  });

  it('uses composite key for list_collaborators delete', () => {
    expect(
      getSyncEntityKey(
        op({
          type: 'delete',
          table: 'list_collaborators',
          data: { list_id: 'l1', user_id: 'u1' },
        })
      )
    ).toBe('list_collaborators:l1:u1');
  });

  it('uses user_id for ui_state', () => {
    expect(
      getSyncEntityKey(
        op({ type: 'update', table: 'ui_state', data: { user_id: 'u1', expanded_lists: [] } })
      )
    ).toBe('ui_state:u1');
  });
});

describe('groupSyncQueueByEntity', () => {
  it('keeps same-entity ops in one ordered group', () => {
    const insert = op({
      id: 'q1',
      timestamp: 1,
      type: 'insert',
      table: 'tasks',
      data: { id: 'task-1' },
    });
    const update = op({
      id: 'q2',
      timestamp: 2,
      type: 'update',
      table: 'tasks',
      data: { id: 'task-1' },
    });
    const del = op({
      id: 'q3',
      timestamp: 3,
      type: 'delete',
      table: 'tasks',
      data: { id: 'task-1' },
    });
    const other = op({
      id: 'q4',
      timestamp: 4,
      type: 'insert',
      table: 'tasks',
      data: { id: 'task-2' },
    });

    const groups = groupSyncQueueByEntity([insert, update, del, other]);

    expect(groups).toHaveLength(2);
    expect(groups[0]).toEqual([insert, update, del]);
    expect(groups[1]).toEqual([other]);
  });
});
