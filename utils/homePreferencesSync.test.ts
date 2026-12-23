import {beforeEach, expect, it} from 'vitest';
import {HomePreferencesSync, type HomePreferencesRemote, type PreferenceRow} from './homePreferencesSync';
import {SETTINGS_KEY, saveSettings} from './appSettings';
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

const settings = (storage: Storage) => JSON.parse(storage.getItem(SETTINGS_KEY)!).values;
it('shares account settings between devices without touching the rest', async () => {
    const a = new MemoryStorage(), b = new MemoryStorage();
    const first = new HomePreferencesSync('u',a,remote,()=>{});
    const second = new HomePreferencesSync('u',b,remote,()=>{});
    first.setSetting('accent','teal'); first.setSetting('unified',false);
    await first.sync(); await second.sync();
    expect(settings(b)).toEqual({accent:'teal',unified:false});
    expect(b.getItem('todolnik.unifiedHome')).toBe('false');
    second.setSetting('accent','pink');
    await second.sync(); await first.sync();
    expect(settings(a)).toEqual({accent:'pink',unified:false});
    expect(first.snapshot()).toEqual({order:[],displays:{}});
});
it('seeds the layout chosen before settings were synced, never over a cloud value', async () => {
    const old = new MemoryStorage();
    old.setItem('todolnik.unifiedHome','false');
    await new HomePreferencesSync('u',old,remote,()=>{}).sync();
    expect(rows.get('setting:unified')).toBe(false);
    const other = new MemoryStorage();
    other.setItem('todolnik.unifiedHome','true');
    await new HomePreferencesSync('u',other,remote,()=>{}).sync();
    expect(rows.get('setting:unified')).toBe(false);
    expect(other.getItem('todolnik.unifiedHome')).toBe('false');
});
it('does not hand settings of one account to the next one on the same device', async () => {
    const storage = new MemoryStorage();
    saveSettings('first',{accent:'orange',unified:false},storage);
    const next = new HomePreferencesSync('second',storage,remote,()=>{});
    await next.sync();
    expect(settings(storage)).toEqual({});
    expect(storage.getItem('todolnik.unifiedHome')).toBeNull();
    expect(rows.size).toBe(0);
});
it('keeps syncing order and displays when the server rejects settings', async () => {
    const strict: HomePreferencesRemote = {...remote, async write(items, seed) {
        if (items.some(row => row.key.startsWith('setting:'))) throw Error('check constraint');
        await remote.write(items, seed);
    }};
    const storage = new MemoryStorage();
    const a = new HomePreferencesSync('u',storage,strict,()=>{});
    a.setSetting('weekStart','sun'); a.setOrder(['habit:a']);
    await a.sync();
    expect(rows.get('order')).toEqual(['habit:a']);
    expect(settings(storage)).toEqual({weekStart:'sun'});
    a.stop();
    await new HomePreferencesSync('u',storage,remote,()=>{}).sync();
    expect(rows.get('setting:weekStart')).toBe('sun');
});
it('ignores settings and values it does not know', async () => {
    rows.set('setting:accent','neon'); rows.set('setting:shadow','deep'); rows.set('setting:density','compact'); rows.set('setting:carryForward',false);
    const storage = new MemoryStorage();
    await new HomePreferencesSync('u',storage,remote,()=>{}).sync();
    expect(settings(storage)).toEqual({density:'compact',carryForward:false});
});
