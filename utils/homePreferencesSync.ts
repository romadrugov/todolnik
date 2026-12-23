import { readHomeOrder, readHabitDisplays, saveHomeOrder, saveHabitDisplays, type HabitDisplay } from './unifiedHome';
import { claimSettings, isSettingName, parseSettings, saveSettings, type AppSettings, type SettingName } from './appSettings';

export type HomePreferences = { order: string[]; displays: Record<string, HabitDisplay> };
export type PreferenceRow = { key: string; value: unknown };
type Pending = { value: unknown; token: string };
export interface HomePreferencesRemote {
    read(): Promise<PreferenceRow[]>;
    write(rows: PreferenceRow[], seed: boolean): Promise<void>;
}
const orderKey = 'order';
const displayPrefix = 'habit:';
const settingPrefix = 'setting:';
const isSetting = (row: PreferenceRow) => row.key.startsWith(settingPrefix);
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
    private settings: Partial<AppSettings>;
    constructor(private userId: string, private storage: Storage, private remote: HomePreferencesRemote,
        private publish: (state: HomePreferences) => void) {
        this.state = { order: readHomeOrder(userId, storage), displays: readHabitDisplays(userId, storage) };
        this.settings = claimSettings(userId, storage);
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
        const settings: Record<string, unknown> = { ...this.settings };
        for (const {key, value} of rows) {
            if (key === orderKey) order = parseOrder(value) ?? order;
            else if (key.startsWith(displayPrefix)) {
                const display = parseDisplay(value);
                if (display) displays[key.slice(displayPrefix.length)] = display;
            } else if (key.startsWith(settingPrefix)) {
                Object.assign(settings, parseSettings({ [key.slice(settingPrefix.length)]: value }));
            }
        }
        this.state = { order, displays };
        saveHomeOrder(this.userId, order, this.storage);
        saveHabitDisplays(this.userId, displays, this.storage);
        if (JSON.stringify(settings) !== JSON.stringify(this.settings)) {
            this.settings = settings;
            saveSettings(this.userId, this.settings, this.storage);
        }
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
    setSetting<K extends SettingName>(name: K, value: AppSettings[K]) { this.edit(settingPrefix + name, value); }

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
    /** Settings go in their own request: if the server rejects one, order and
     * habit displays still sync and the setting stays queued. Returns sent keys. */
    private async write(rows: PreferenceRow[], seed: boolean): Promise<Set<string>> {
        const home = rows.filter(row => !isSetting(row)), settings = rows.filter(isSetting);
        if (home.length) await this.remote.write(home, seed);
        if (settings.length) {
            try { await this.remote.write(settings, seed); }
            catch { return new Set(home.map(row => row.key)); }
        }
        return new Set(rows.map(row => row.key));
    }
    private async pass() {
        const pending = this.pending();
        if (pending.length) {
            const sent = await this.write(pending.map(([key, entry]) => ({key, value: entry.value})), false);
            if (!this.active) return;
            const latest = new Map(this.pending());
            for (const [key, entry] of pending) {
                if (!sent.has(key)) continue;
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
        for (const [name, value] of Object.entries(this.settings)) {
            const key = settingPrefix + name;
            if (isSettingName(name) && !existing.has(key) && !dirty.has(key)) seeds.push({key, value});
        }
        if (seeds.length) {
            // ON CONFLICT DO NOTHING: a second device must never overwrite the first seed.
            await this.write(seeds, true);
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
