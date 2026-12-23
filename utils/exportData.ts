import type { Habit, List, Task } from '../types';

/** Everything the person created, as stored in the app; members of shared lists are left out. */
export function buildExport(data: { tasks: Task[]; lists: List[]; habits: Habit[] }, version: string, now = new Date()) {
    return {
        app: 'todolnik',
        version,
        exportedAt: now.toISOString(),
        lists: data.lists.map(({ collaborators: _c, sharedWithAvatars: _a, ...list }) => list),
        tasks: data.tasks,
        habits: data.habits,
    };
}

export function downloadJson(name: string, value: unknown) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    // Safari reads the blob after the click handler returns.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
