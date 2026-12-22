import type { View } from '../types';

const views: readonly View[] = ['tasks', 'lists', 'habits', 'addTask', 'addHabit', 'profile', 'listDetail', 'login', 'landing'];

/** The unified dashboard keeps its internal tasks key (scroll and persistence),
 * but no longer exposes separate tasks/habits destinations. */
export function normalizeHomeView(view: View, unified: boolean): View {
    return unified && view === 'habits' ? 'tasks' : view;
}

/** Habit editors belong to a live session, not cold starts or old history entries. */
export function persistentView(view: View, unified = false): View {
    return normalizeHomeView(view === 'addHabit' ? 'habits' : view, unified);
}

export function readRestorableView(value: string | null | undefined, unified = false): View | null {
    const route = value?.replace(/^#/, '').split(/[?#&]/)[0];
    if (route === 'today') return 'tasks';
    if (route === 'habitStats') return normalizeHomeView('habits', unified);
    return views.includes(route as View) ? persistentView(route as View, unified) : null;
}

/** A bare URL is an explicit dashboard destination when unified home is enabled. */
export function readLocationView(hash: string, unified: boolean): View | null {
    return unified && (hash === '' || hash === '#') ? 'tasks' : readRestorableView(hash, unified);
}

export function resolveStartupView(hash: string, savedView: string | null, unified = false): View {
    return readLocationView(hash, unified) ?? readRestorableView(savedView, unified) ?? 'tasks';
}

export function viewUrl(view: View | 'editSubtask', unified: boolean): string {
    if (view === 'editSubtask') return '/#editSubtask';
    const normalized = normalizeHomeView(view, unified);
    return unified && normalized === 'tasks' ? '/' : `/#${normalized}`;
}
