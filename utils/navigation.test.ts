import { describe, expect, it } from 'vitest';
import { persistentView, readRestorableView, resolveStartupView } from './navigation';

describe('habit editor cold start and history', () => {
    it.each([['#addHabit', 'tasks'], ['', 'addHabit'], ['#addHabit?draft=1', 'addHabit'], ['#addHabit&access_token=x', 'tasks']])('restores habits for %s / %s', (hash, saved) => {
        expect(resolveStartupView(hash, saved)).toBe('habits');
    });
    it('prioritizes explicit main tabs over a stale editor or habits preference', () => {
        expect(resolveStartupView('#tasks', 'addHabit')).toBe('tasks');
        expect(resolveStartupView('#lists', 'habits')).toBe('lists');
    });
    it('does not reopen an abandoned editor from history', () => {
        expect(readRestorableView('addHabit')).toBe('habits');
        expect(persistentView('addHabit')).toBe('habits');
        expect(readRestorableView('habitStats')).toBe('habits');
    });
    it('preserves task editing and regular routes', () => {
        expect(resolveStartupView('#addTask', 'habits')).toBe('addTask');
        expect(resolveStartupView('#profile', 'tasks')).toBe('profile');
        expect(resolveStartupView('#unknown', null)).toBe('tasks');
    });
});
