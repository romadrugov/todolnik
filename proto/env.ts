/** The page has no address and no storage of its own, so the app gets both from here. */
type Entry = { state: any; url: string };
let entries: Entry[] = [{ state: null, url: 'https://demo.local/' }], at = 0;
const url = () => new URL(entries[at].url);
export const demoLocation = {
  get hash() { return url().hash; }, set hash(value: string) { demoHistory.pushState(null, '', `/${value}`); },
  get href() { return url().href; }, get pathname() { return url().pathname; }, get search() { return url().search; }, get origin() { return url().origin; },
  reload() {}, replace() {}, assign() {},
};
export const demoHistory = {
  get state() { return entries[at].state; }, get length() { return entries.length; }, scrollRestoration: 'auto',
  pushState(state: any, _: string, to?: string) { entries = [...entries.slice(0, at + 1), { state, url: new URL(to ?? '', entries[at].url).href }]; at++; },
  replaceState(state: any, _: string, to?: string) { entries[at] = { state, url: new URL(to ?? '', entries[at].url).href }; },
  go(by: number) { setTimeout(() => { if (!entries[at + by]) return; at += by; window.dispatchEvent(new PopStateEvent('popstate', { state: entries[at].state })); }); },
  back() { this.go(-1); }, forward() { this.go(1); },
};
const kept = new Map<string, string>();
export const demoStorage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, String(value)); }, removeItem: (key: string) => { kept.delete(key); }, clear: () => kept.clear(), key: (i: number) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
/** Reminders look allowed, and nothing is ever sent. */
Object.defineProperty(window, 'Notification', { configurable: true, value: class { static permission = 'granted'; static requestPermission = async () => 'granted'; } });
