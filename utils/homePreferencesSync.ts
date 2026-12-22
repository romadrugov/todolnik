import { readHomeOrder, readHabitDisplays, saveHomeOrder, saveHabitDisplays, type HabitDisplay } from './unifiedHome';

export type HomePreferences = { order: string[]; displays: Record<string, HabitDisplay> };
export type PreferenceRow = { key: string; value: unknown };
type Pending = { value: unknown; token: string };
export interface HomePreferencesRemote {
    read(): Promise<PreferenceRow[]>;
    write(rows: PreferenceRow[], seed: boolean): Promise<void>;
}
const orderKey = 'order';
const displayPrefix = 'habit:';
const pendingPrefix = (userId: string) => 'todolnik.homePreferences.pending.' + userId + '.';
function parseOrder(value: unknown): string[] | undefined {
    if (!Array.isArray(value) || !value.every(id => typeof id === 'string')) return;
    return [...new Set(value)];
}
function parseDisplay(value: unknown): HabitDisplay | undefined {
    const d = value as HabitDisplay | null;
    return d && ['Today', 'Weekly', 'Overall', 'Streak'].includes(d.view) && [1, 2, 3, 4].includes(d.weeks)
        ? { view: d.view, weeks: d.weeks } : undefined;
}

/** Per-account, per-setting queue. Legacy local settings seed only missing cloud rows.
 * Explicit changes are optimistic and retried after reconnect/restart. */
export class HomePreferencesSync {
    private active = true;
    private running: Promise<void> | null = null;
    private requested = false;
    private state: HomePreferences;
    constructor(private userId: string, private storage: Storage, private remote: HomePreferencesRemote,
        private publish: (state: HomePreferences) => void) {
        this.state = { order: readHomeOrder(userId, storage), displays: readHabitDisplays(userId, storage) };
        // Recover queued edits even if the app was closed between queue and cache writes.
        this.apply(this.pending().map(([key, entry]) => ({ key, value: entry.value })));
    }
    snapshot() { return this.state; }
    stop() { this.active = false; }
    private pending(): [string, Pending][] {
        const prefix = pendingPrefix(this.userId);
        const entries: [string, Pending][] = [];
        for (let i = 0; i < this.storage.length; i++) {
            const k = this.storage.key(i);
            if (!k?.startsWith(prefix)) continue;
            try {
                const entry = JSON.parse(this.storage.getItem(k)!);
                if (typeof entry?.token === 'string') entries.push([k.slice(prefix.length), entry]);
            } catch { /* ignore corrupt local data */ }
        }
        return entries;
    }
    private apply(rows: PreferenceRow[]) {
        let order = this.state.order;
        const displays = { ...this.state.displays };
        for (const {key, value} of rows) {
            if (key === orderKey) order = parseOrder(value) ?? order;
            else if (key.startsWith(displayPrefix)) {
                const display = parseDisplay(value);
                if (display) displays[key.slice(displayPrefix.length)] = display;
            }
        }
        this.state = { order, displays };
        saveHomeOrder(this.userId, order, this.storage);
        saveHabitDisplays(this.userId, displays, this.storage);
    }
    private edit(key: string, value: unknown) {
        if (!this.active) return;
        const token = Date.now() + ':' + Math.random();
        this.storage.setItem(pendingPrefix(this.userId) + key, JSON.stringify({ value, token }));
        this.apply([{ key, value }]);
        this.publish(this.state);
        void this.sync();
    }
    setOrder(order: string[]) { this.edit(orderKey, order); }
    setDisplay(habitId: string, display: HabitDisplay) { this.edit(displayPrefix + habitId, display); }

    sync(): Promise<void> {
        if (!this.active) return Promise.resolve();
        this.requested = true;
        if (!this.running) {
            this.running = (async () => {
                while (this.active && this.requested) {
                    this.requested = false;
                    try { await this.pass(); }
                    catch { /* retain queue and cache; retry on reconnect, focus or polling */ }
                }
            })().finally(() => { this.running = null; if (this.active && this.requested) void this.sync(); });
        }
        return this.running;
    }
    private async pass() {
        const pending = this.pending();
        if (pending.length) {
            await this.remote.write(pending.map(([key, entry]) => ({key, value: entry.value})), false);
            if (!this.active) return;
            const latest = new Map(this.pending());
            for (const [key, entry] of pending) {
                if (latest.get(key)?.token === entry.token) this.storage.removeItem(pendingPrefix(this.userId) + key);
            }
        }
        let rows = await this.remote.read();
        if (!this.active) return;
        const existing = new Set(rows.map(row => row.key));
        const dirty = new Set(this.pending().map(([key]) => key));
        const seeds: PreferenceRow[] = [];
        if (this.state.order.length && !existing.has(orderKey) && !dirty.has(orderKey)) {
            seeds.push({key: orderKey, value: this.state.order});
        }
        for (const [id, display] of Object.entries(this.state.displays)) {
            const key = displayPrefix + id;
            if (!existing.has(key) && !dirty.has(key)) seeds.push({key, value: display});
        }
        if (seeds.length) {
            // ON CONFLICT DO NOTHING: a second device must never overwrite the first seed.
            await this.remote.write(seeds, true);
            if (!this.active) return;
            rows = await this.remote.read();
            if (!this.active) return;
        }
        const latest = this.pending();
        const latestKeys = new Set(latest.map(([key]) => key));
        this.apply(rows.filter(row => !latestKeys.has(row.key)));
        this.apply(latest.map(([key, entry]) => ({key, value: entry.value})));
        this.publish(this.state);
    }
}
