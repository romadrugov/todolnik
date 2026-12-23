import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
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

export async function downloadJson(name: string, value: unknown): Promise<void> {
    if (Capacitor.isNativePlatform()) {
        // Android WebView ignores blob downloads: hand the file to the system share sheet.
        const { uri } = await Filesystem.writeFile({
            path: name, data: JSON.stringify(value, null, 2), directory: Directory.Cache, encoding: Encoding.UTF8,
        });
        try {
            await Share.share({ title: name, files: [uri] });
        } catch (error) {
            // Closing the sheet rejects too, and that is not a failure.
            if (!/cancel/i.test(error instanceof Error ? error.message : String(error))) throw error;
        }
        return;
    }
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
