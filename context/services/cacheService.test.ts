import { beforeEach, describe, expect, it } from 'vitest';
import { saveToCache, loadFromCache, clearCache, addLeftListId } from './cacheService';
import type { Habit, List, Task } from '../../types';

const ui = { expandedLists: {}, hiddenCompletedLists: {}, hiddenSubtasks: {} };
const habits = [{ id: 'water', userId: 'u', completedOn: ['2026-12-22','2026-12-22'], healthWaterEvents: [{ id: 'a' }] }] as unknown as Habit[];
const lists = [{ id: 'list' }] as List[];
const tasks = [{ id: 'task', listId: 'list' }] as Task[];

describe('startup cache', () => {
    beforeEach(() => localStorage.clear());
    it('restores tasks and habit progress from a complete snapshot', () => {
        saveToCache('u', lists, tasks, ui, habits);
        expect(loadFromCache('u')).toMatchObject({ lists, tasks, habits });
    });
    it('preserves legacy task cache without inventing a known empty habits list', () => {
        saveToCache('u', lists, tasks, ui);
        expect(loadFromCache('u')?.tasks).toEqual(tasks);
        expect(loadFromCache('u')?.habits).toBeUndefined();
    });
    it('preserves habits when a lists-only operation saves the cache', () => {
        saveToCache('u', lists, tasks, ui, habits);
        saveToCache('u', [], [], ui);
        expect(loadFromCache('u')?.habits).toEqual(habits);
    });
    it('persists deletions and a genuinely empty snapshot', () => {
        saveToCache('u', lists, tasks, ui, habits);
        saveToCache('u', [], [], ui, []);
        expect(loadFromCache('u')).toMatchObject({ lists: [], tasks: [], habits: [] });
    });
    it('keeps stale snapshots for immediate display but never treats them as fresh', () => {
        saveToCache('u', lists, tasks, ui, habits);
        const raw = JSON.parse(localStorage.getItem('todolnik_cache')!);
        raw.timestamp -= 3 * 24 * 60 * 60 * 1000;
        localStorage.setItem('todolnik_cache', JSON.stringify(raw));
        expect(loadFromCache('u')).toMatchObject({ habits, isFresh: false });
        expect(loadFromCache('u', true)).toBeNull();
    });
    it('never returns another user’s snapshot and clears it on logout', () => {
        saveToCache('u', lists, tasks, ui, habits);
        expect(loadFromCache('other')).toBeNull();
        saveToCache('u', lists, tasks, ui, habits);
        clearCache();
        expect(loadFromCache('u')).toBeNull();
    });
    it('does not resurrect lists the user has left', () => {
        saveToCache('u', lists, tasks, ui, habits);
        addLeftListId('u','list');
        expect(loadFromCache('u')).toMatchObject({ lists: [], tasks: [], habits });
    });
});
