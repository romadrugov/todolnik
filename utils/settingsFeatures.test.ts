import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { Habit, List, Task } from '../types';
import { motionAllowed } from '../components/feed/motion';
import { applyAppearance, getTheme, setTheme } from './appearance';
import { blendColors, parseColor } from './barColor';
import { claimSettings, getAppSettings, parseSettings, saveLocalSetting } from './appSettings';
import { getMultipleWeeks, orderWeekdays } from './dateUtils';
import { getDayProgress, getProgressStats, getWeekProgress } from './dayProgress';
import { buildCheckins, checkinBody, CHECKIN_DAYS } from './eveningCheckin';
import { buildExport } from './exportData';
import { getNotificationSettings, NOTIFICATION_SETTINGS_KEY, remindersAllowed, saveNotificationSettings } from './notificationSettings';

// Wednesday
const now = new Date(2026, 11, 23, 12, 0);
const list = { id: 'l', name: 'Home', color: 'c', textColor: 't', position: 0 } as List;
const task = (id: string, over: Partial<Task> = {}) =>
    ({ id, title: id, listId: 'l', dueDate: '2026-12-23', completedOn: [], subtasks: [], position: 0, carryOver: true, ...over }) as unknown as Task;
const habit = (id: string, over: Partial<Habit> = {}) =>
    ({ id, title: id, type: 'do', approach: 'yes_no', startDate: '2026-12-01', completedOn: [], position: 0, color: 'c', textColor: 't', ...over }) as unknown as Habit;

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(now); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.documentElement.className = ''; document.documentElement.removeAttribute('data-accent'); });

describe('account settings', () => {
    it('drops unknown names and invalid values', () => {
        expect(parseSettings({ accent: 'plaid', weekStart: 'sun', unified: 'yes', carryForward: false, look: 'calm', density: 'huge', group: 'time', toString: true }))
            .toEqual({ weekStart: 'sun', carryForward: false, look: 'calm', group: 'time' });
        localStorage.setItem('todolnik.settings', 'broken');
        expect(getAppSettings()).toEqual({ accent: 'violet', weekStart: 'mon', unified: true, carryForward: true, look: 'color', density: 'cozy', group: 'lists', doneLast: true, motion: true });
    });
    it('turns animations off for the whole page', () => {
        vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {} }));
        expect(motionAllowed()).toBe(true);
        saveLocalSetting('motion', false);
        applyAppearance();
        expect(motionAllowed()).toBe(false);
        expect(document.documentElement.hasAttribute('data-still')).toBe(true);
        saveLocalSetting('motion', true);
        applyAppearance();
        expect(document.documentElement.hasAttribute('data-still')).toBe(false);
    });
    it('keeps the layout chosen before the update and does not hand settings to another account', () => {
        localStorage.setItem('todolnik.unifiedHome', 'false');
        expect(claimSettings('a')).toEqual({ unified: false });
        expect(claimSettings('b')).toEqual({});
        expect(getAppSettings().unified).toBe(true);
    });
    it('starts the week on the chosen day', () => {
        expect(getMultipleWeeks(1)[0]).toEqual(expect.arrayContaining(['2026-12-21', '2026-12-27']));
        expect(getMultipleWeeks(1)[0][0]).toBe('2026-12-21');
        saveLocalSetting('weekStart', 'sun');
        expect(getMultipleWeeks(1)[0][0]).toBe('2026-12-20');
        expect(getMultipleWeeks(1)[0][6]).toBe('2026-12-26');
        expect(orderWeekdays(['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'])[0]).toBe('su');
    });
});

describe('appearance', () => {
    it('follows a dark device with the system theme and lets a manual choice win', () => {
        vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn() }));
        localStorage.setItem('theme', 'system');
        applyAppearance();
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        setTheme('light');
        expect(getTheme()).toBe('light');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
    });
    it('marks every accent except the default one', () => {
        saveLocalSetting('accent', 'teal');
        applyAppearance();
        expect(document.documentElement.dataset.accent).toBe('teal');
        saveLocalSetting('accent', 'violet');
        applyAppearance();
        expect(document.documentElement.hasAttribute('data-accent')).toBe(false);
    });
});

describe('status bar color', () => {
    it('shades the screen under a sheet and ignores layers without a color', () => {
        expect(blendColors(['rgb(255, 251, 254)', 'rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0.36)'])).toBe('#a3a1a3');
        expect(blendColors(['rgb(255, 251, 254)', 'rgb(18, 16, 22)'])).toBe('#121016');
        expect(blendColors([''])).toBeNull();
    });
    it('reads the color that a browser returns for color-mix()', () => {
        expect(parseColor('color(srgb 1 0.5 0 / 0.5)')).toEqual({ rgb: [255, 127.5, 0], alpha: 0.5 });
    });
});

describe('progress', () => {
    const tasks = [task('done', { completedOn: ['2026-12-23'] }), task('open')];
    const habits = [habit('read', { completedOn: ['2026-12-22', '2026-12-23'] }), habit('run'), habit('sugar', { type: 'avoid', completedOn: ['2026-12-10'] })];
    it('names only what is still open', () => {
        expect(getDayProgress(tasks, [list], habits, '2026-12-23')).toMatchObject({ total: 5, completed: 3, openTasks: ['open'], openHabits: ['run'] });
    });
    it('leaves future days of the week empty', () => {
        const week = getWeekProgress(tasks, [list], habits);
        expect(week.map(day => day.fraction === null)).toEqual([false, false, false, true, true, true, true]);
    });
    it('does not count slips of an avoid habit as done', () => {
        const stats = getProgressStats(tasks, habits);
        expect(stats.done).toBe(3);
        expect(stats.running.map(streak => streak.id)).toEqual(['sugar', 'read']);
        expect(stats.best).toBeGreaterThanOrEqual(stats.running[0].days);
    });
});

describe('notifications of this device', () => {
    it('ignores broken data and gates reminders with both switches', () => {
        localStorage.setItem(NOTIFICATION_SETTINGS_KEY, '{"checkinTime":"99:00","enabled":"no"}');
        expect(getNotificationSettings()).toEqual({ enabled: true, reminders: true, checkin: false, checkinTime: '21:00' });
        saveNotificationSettings({ reminders: false });
        expect(remindersAllowed()).toBe(false);
        saveNotificationSettings({ reminders: true, enabled: false });
        expect(remindersAllowed()).toBe(false);
    });
    const day = (openTasks: string[]) => ({ total: 1, completed: 0, fraction: 0, openTasks, openHabits: [] });
    it('shortens a long list of open items', () => {
        expect(checkinBody({ openTasks: ['a', 'b'], openHabits: ['c', 'd', 'e'] })).toBe('Still open: a, b, c and 2 more');
        expect(checkinBody({ openTasks: [], openHabits: [] })).toBeNull();
    });
    it('plans a week and skips today when everything is done or the time has passed', () => {
        const all = buildCheckins('21:00', day(['a']), now);
        expect(all).toHaveLength(CHECKIN_DAYS);
        expect(all[0]).toMatchObject({ id: 'checkin-2026-12-23', body: 'Still open: a', scheduledFor: new Date(2026, 11, 23, 21).toISOString() });
        expect(all[1].body).not.toContain('Still open: a');
        expect(buildCheckins('21:00', day([]), now)[0].dueDate).toBe('2026-12-24');
        expect(buildCheckins('09:00', day(['a']), now)[0].dueDate).toBe('2026-12-24');
    });
});

it('exports own data without people from shared lists', () => {
    const shared = { ...list, collaborators: [{ email: 'x@example.com' }], sharedWithAvatars: ['u'] } as unknown as List;
    const file = buildExport({ tasks: [task('a')], lists: [shared], habits: [habit('h')] }, '1.0.0', now);
    expect(JSON.stringify(file)).not.toContain('x@example.com');
    expect(file).toMatchObject({ app: 'todolnik', version: '1.0.0', lists: [{ id: 'l' }], tasks: [{ id: 'a' }], habits: [{ id: 'h' }] });
});
