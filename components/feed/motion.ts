import { useEffect, useRef, useState } from 'react';
import { getAppSettings } from '../../utils/appSettings';

/** False for people who asked for less motion, here or in their system, and where the browser cannot tell (tests). */
export const motionAllowed = (): boolean =>
    getAppSettings().motion && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const NONE: ReadonlySet<string> = new Set();

/**
 * Ids that were completed a moment ago in front of the user. They stay where they are for
 * `delay` ms, so the completion can be seen before the item moves away.
 * `scope` is what the ids belong to (the day): nothing lingers when it changes.
 */
export function useLingering(ids: readonly string[], isDone: (id: string) => boolean, scope: string, delay: number): ReadonlySet<string> {
    const open = ids.filter(id => !isDone(id));
    const [seen, setSeen] = useState({ scope, open, lingering: NONE });
    const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

    let lingering = seen.lingering;
    if (seen.scope !== scope || seen.open.length !== open.length || seen.open.some((id, i) => id !== open[i])) {
        lingering = NONE;
        if (seen.scope === scope) {
            const wasOpen = new Set(seen.open);
            const next = ids.filter(id => isDone(id) && (seen.lingering.has(id) || (wasOpen.has(id) && motionAllowed())));
            if (next.length) lingering = new Set(next);
        }
        setSeen({ scope, open, lingering });
    }

    useEffect(() => {
        for (const [id, timer] of timers.current) {
            if (lingering.has(id)) continue;
            clearTimeout(timer);
            timers.current.delete(id);
        }
        for (const id of lingering) {
            if (timers.current.has(id)) continue;
            timers.current.set(id, setTimeout(() => {
                timers.current.delete(id);
                setSeen(current => ({ ...current, lingering: new Set([...current.lingering].filter(other => other !== id)) }));
            }, delay));
        }
    }, [lingering, delay]);
    useEffect(() => {
        const running = timers.current;
        return () => { running.forEach(clearTimeout); running.clear(); };
    }, []);
    return lingering;
}

/** True for a moment after `value` turns true; never on the first render. */
export function useJustTurnedOn(value: boolean, duration = 700): boolean {
    const [state, setState] = useState({ value, on: false });
    if (state.value !== value) setState({ value, on: value });
    useEffect(() => {
        if (!state.on) return;
        const timer = setTimeout(() => setState(current => ({ ...current, on: false })), duration);
        return () => clearTimeout(timer);
    }, [state, duration]);
    return state.on;
}
