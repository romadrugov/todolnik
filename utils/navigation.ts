import type { View } from '../types';

const views: readonly View[] = ['tasks', 'lists', 'habits', 'addTask', 'addHabit', 'profile', 'listDetail', 'login', 'landing'];

/** Habit editors belong to a live session, not cold starts or old history entries. */
export function persistentView(view: View): View {
    return view === 'addHabit' ? 'habits' : view;
}

export function readRestorableView(value: string | null | undefined): View | null {
    const route = value?.replace(/^#/, '').split(/[?&]/)[0];
    if (route === 'habitStats') return 'habits';
    return views.includes(route as View) ? persistentView(route as View) : null;
}

export function resolveStartupView(hash: string, savedView: string | null): View {
    return readRestorableView(hash) ?? readRestorableView(savedView) ?? 'tasks';
}
