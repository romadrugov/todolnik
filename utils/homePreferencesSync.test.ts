import {beforeEach, expect, it} from 'vitest';
import {HomePreferencesSync, type HomePreferencesRemote, type PreferenceRow} from './homePreferencesSync';
import {saveHomeOrder, saveHabitDisplays, readHomeOrder} from './unifiedHome';

class MemoryStorage implements Storage {
    private values = new Map<string, string>();
    get length() { return this.values.size; }
    clear() { this.values.clear(); }
    key(index: number) { return [...this.values.keys()][index] ?? null; }
    getItem(key: string) { return this.values.get(key) ?? null; }
    setItem(key: string, value: string) { this.values.set(key, value); }
    removeItem(key: string) { this.values.delete(key); }
}
let rows: Map<string, unknown>, remote: HomePreferencesRemote, online: boolean;
beforeEach(() => {
    rows = new Map(); online = true;
    remote = {
        async read() { if (!online) throw Error('offline'); return [...rows].map(([key,value]) => ({key,value})); },
        async write(items, seed) {
            if (!online) throw Error('offline');
            for (const {key,value} of items) if (!seed || !rows.has(key)) rows.set(key,value);
        },
    };
});
const weekly = {view:'Weekly', weeks:2} as const;
const streak = {view:'Streak', weeks:1} as const;
it('migrates first device and uses cloud order and display rather than stale local preferences on second device', async () => {
    const a = new MemoryStorage(), b = new MemoryStorage();
    saveHomeOrder('u', ['habit:a','list:b'], a);
    saveHabitDisplays('u', {a:streak}, a);
    saveHomeOrder('u', ['list:b','habit:a'], b);
    saveHabitDisplays('u', {a:weekly,b:weekly}, b);
    const first = new HomePreferencesSync('u',a,remote,()=>{});
    const second = new HomePreferencesSync('u',b,remote,()=>{});
    await first.sync(); await second.sync(); await first.sync();
    expect(second.snapshot()).toEqual({order:['habit:a','list:b'],displays:{a:streak,b:weekly}});
    expect(first.snapshot()).toEqual(second.snapshot());
    expect(readHomeOrder('u',b)).toEqual(['habit:a','list:b']);
});
it('syncs separate changes in each direction without overwriting unrelated settings', async () => {
    const a = new HomePreferencesSync('u',new MemoryStorage(),remote,()=>{});
    const b = new HomePreferencesSync('u',new MemoryStorage(),remote,()=>{});
    a.setOrder(['list:b','habit:a']); b.setDisplay('a',streak);
    await Promise.all([a.sync(),b.sync()]);
    a.setDisplay('b',weekly); b.setOrder(['habit:a','list:b']);
    await Promise.all([a.sync(),b.sync()]); await Promise.all([a.sync(),b.sync()]);
    expect(a.snapshot()).toEqual({order:['habit:a','list:b'],displays:{a:streak,b:weekly}});
    expect(b.snapshot()).toEqual(a.snapshot());
});
it('keeps offline updates through restart without overwriting cloud changes to other habits', async () => {
    const storage = new MemoryStorage();
    const a = new HomePreferencesSync('u',storage,remote,()=>{});
    online = false; a.setOrder(['habit:a','list:b']); a.setDisplay('a',streak);
    await a.sync(); a.stop();
    rows.set('habit:b',weekly); online = true;
    const reopened = new HomePreferencesSync('u',storage,remote,()=>{});
    expect(reopened.snapshot().order).toEqual(['habit:a','list:b']);
    await reopened.sync();
    expect(reopened.snapshot()).toEqual({order:['habit:a','list:b'],displays:{a:streak,b:weekly}});
    expect(new HomePreferencesSync('other',storage,remote,()=>{}).snapshot()).toEqual({order:[],displays:{}});
});
it('does not roll back an edit during an in-flight write', async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve=>release=resolve);
    const delayed: HomePreferencesRemote = {...remote, async write(items:PreferenceRow[],seed:boolean) { await gate; await remote.write(items,seed); }};
    const a = new HomePreferencesSync('u',new MemoryStorage(),delayed,()=>{});
    a.setOrder(['list:b','habit:a']);
    a.setOrder(['habit:a','list:b']);
    release(); await a.sync();
    expect(a.snapshot().order).toEqual(['habit:a','list:b']);
    expect(rows.get('order')).toEqual(['habit:a','list:b']);
});
