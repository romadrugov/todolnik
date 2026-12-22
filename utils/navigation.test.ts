import { describe, expect, it } from 'vitest';
import { persistentView, readRestorableView, resolveStartupView, viewUrl } from './navigation';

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

describe('unified dashboard URL', () => {
    it.each(['', '#', '#tasks', '#habits', '#today', '#addHabit', '#habitStats', '#habits#access_token=example'])('maps %s to the dashboard instead of the last saved screen', hash => {
        expect(resolveStartupView(hash, 'profile', true)).toBe('tasks');
        expect(viewUrl(resolveStartupView(hash, 'profile', true), true)).toBe('/');
    });
    it('keeps distinct screens and the split-mode rollback', () => {
        expect(viewUrl('habits', true)).toBe('/');
        expect(viewUrl('tasks', false)).toBe('/#tasks');
        expect(viewUrl('habits', false)).toBe('/#habits');
        expect(viewUrl('lists', true)).toBe('/#lists');
        expect(viewUrl('profile', true)).toBe('/#profile');
        expect(viewUrl('addHabit', true)).toBe('/#addHabit');
        expect(viewUrl('editSubtask', true)).toBe('/#editSubtask');
        expect(resolveStartupView('#profile', 'tasks', true)).toBe('profile');
        expect(resolveStartupView('#habits', 'tasks', false)).toBe('habits');
        expect(resolveStartupView('', 'habits', false)).toBe('habits');
    });
});
