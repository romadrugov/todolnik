import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import { HomePreferencesSync, type HomePreferences, type HomePreferencesRemote } from '../utils/homePreferencesSync';
import { readHomeOrder, readHabitDisplays, type HabitDisplay } from '../utils/unifiedHome';
import { saveLocalSetting, useAppSettings, type AppSettings, type SettingName } from '../utils/appSettings';

export type SetSetting = <K extends SettingName>(name: K, value: AppSettings[K]) => void;
type PreferencesContext = HomePreferences & {
    setOrder: (order: string[]) => void;
    setDisplay: (habitId: string, display: HabitDisplay) => void;
    setSetting: SetSetting;
};
const Context = createContext<PreferencesContext | undefined>(undefined);
export const useHomePreferences = () => useContext(Context);
/** Account settings and their setter. The change applies at once and syncs in the background. */
export function useSettings(): [AppSettings, SetSetting] {
    const preferences = useHomePreferences();
    return [useAppSettings(), preferences?.setSetting ?? saveLocalSetting];
}

export function HomePreferencesProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
    const [snapshot, setSnapshot] = useState<{ userId: string; state: HomePreferences }>(() => ({
        userId, state: { order: readHomeOrder(userId), displays: readHabitDisplays(userId) },
    }));
    const state = snapshot.userId === userId ? snapshot.state : {order: readHomeOrder(userId), displays: readHabitDisplays(userId)};
    const syncRef = useRef<HomePreferencesSync | null>(null);
    useEffect(() => {
        if (!userId) return;
        const remote: HomePreferencesRemote = {
            async read() {
                const {data, error} = await supabase.from('home_preferences').select('key,value').eq('user_id', userId);
                if (error) throw error;
                return data ?? [];
            },
            async write(rows, seed) {
                const {error} = await supabase.from('home_preferences').upsert(
                    rows.map(row => ({...row, user_id: userId})) as any,
                    {onConflict: 'user_id,key', ignoreDuplicates: seed}
                );
                if (error) throw error;
            },
        };
        const setState = (state: HomePreferences) => setSnapshot({userId, state});
        const sync = new HomePreferencesSync(userId, localStorage, remote, setState);
        syncRef.current = sync;
        setState(sync.snapshot());
        const refresh = () => { if (navigator.onLine) void sync.sync(); };
        const visibility = () => { if (document.visibilityState === 'visible') refresh(); };
        const storageChanged = (event: StorageEvent) => {
            if (event.key?.startsWith('todolnik.homePreferences.pending.' + userId + '.')) refresh();
        };
        const channel = supabase.channel('home-preferences-' + userId)
            .on('postgres_changes', {event: '*', schema: 'public', table: 'home_preferences', filter: 'user_id=eq.' + userId}, refresh)
            .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
        refresh();
        window.addEventListener('online', refresh);
        window.addEventListener('focus', refresh);
        window.addEventListener('storage', storageChanged);
        document.addEventListener('visibilitychange', visibility);
        const timer = window.setInterval(visibility, 30000);
        return () => {
            sync.stop();
            syncRef.current = null;
            window.clearInterval(timer);
            window.removeEventListener('online', refresh);
            window.removeEventListener('focus', refresh);
            window.removeEventListener('storage', storageChanged);
            document.removeEventListener('visibilitychange', visibility);
            void supabase.removeChannel(channel);
        };
    }, [userId]);
    return <Context.Provider value={userId ? {
        ...state,
        setOrder: order => syncRef.current?.setOrder(order),
        setDisplay: (id, display) => syncRef.current?.setDisplay(id, display),
        setSetting: (name, value) => syncRef.current?.setSetting(name, value),
    } : undefined}>{children}</Context.Provider>;
}
