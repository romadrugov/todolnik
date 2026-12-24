import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, BriefcaseBusiness, CandyOff, GlassWater, GraduationCap, HeartPulse, House, PersonStanding, Plane, ShoppingCart, type LucideIcon } from 'lucide-react';
import type { Habit } from '../../types';
import { useStore } from '../../context/AppContext';
import { listColorOptions } from '../../utils/listColors';

/** Ready-made lists and habits for the first visit. */
const colorOf = (name: string) => listColorOptions.find(option => option.color.includes(`-${name}-`)) ?? listColorOptions[0];

export type ListIdea = { name: string; icon: LucideIcon; shape: string; color: string; textColor: string };
export const LIST_IDEAS: ListIdea[] = [
    { name: 'home', icon: House, shape: 'shape-cookie', ...colorOf('amber') },
    { name: 'work', icon: BriefcaseBusiness, shape: 'shape-gem', ...colorOf('blue') },
    { name: 'shopping', icon: ShoppingCart, shape: 'shape-clover', ...colorOf('green') },
    { name: 'health', icon: HeartPulse, shape: 'shape-flower', ...colorOf('rose') },
    { name: 'study', icon: GraduationCap, shape: 'shape-sunny', ...colorOf('indigo') },
    { name: 'travel', icon: Plane, shape: 'shape-burst', ...colorOf('teal') },
];

/** What the form of a new habit opens with. */
export type HabitIdea = Pick<Habit, 'title' | 'type' | 'color' | 'textColor'> & Partial<Pick<Habit, 'dailyCount' | 'unit' | 'approach' | 'goalType' | 'goalTarget'>>;
export const HABIT_IDEAS: { icon: LucideIcon; shape: string; habit: HabitIdea }[] = [
    { icon: GlassWater, shape: 'shape-clover', habit: { title: 'drink water', type: 'do', dailyCount: 8, unit: 'glasses', ...colorOf('teal') } },
    { icon: BookOpen, shape: 'shape-gem', habit: { title: 'read', type: 'do', approach: 'goal', goalType: 'time', goalTarget: 20, ...colorOf('indigo') } },
    { icon: PersonStanding, shape: 'shape-flower', habit: { title: 'stretch', type: 'do', ...colorOf('orange') } },
    { icon: CandyOff, shape: 'shape-sunny', habit: { title: 'no sweets', type: 'avoid', ...colorOf('pink') } },
];

/** Creates several lists one after another. The component that uses it has to stay on the screen until they are all there. */
export function useCreateLists() {
    const store = useStore();
    const latest = useRef(store);
    latest.current = store;
    const isMounted = useRef(true);
    useEffect(() => { isMounted.current = true; return () => { isMounted.current = false; }; }, []);
    const [isCreating, setIsCreating] = useState(false);

    /** Rejects when a list could not be saved. */
    const create = useCallback(async (ideas: ListIdea[]): Promise<void> => {
        setIsCreating(true);
        try {
            for (const { name, color, textColor } of ideas) {
                if (!isMounted.current) return;
                // A second try after a failure goes on from where the first one stopped.
                if (latest.current.lists.some(list => list.name === name)) continue;
                const created = await latest.current.addList({ name, color, textColor });
                if (!created) throw new Error('the list could not be created');
                // The store adds a list to the ones it knows, so each has to get there before the next.
                for (let i = 0; i < 20 && isMounted.current && !latest.current.lists.some(list => list.id === created.id); i++) await new Promise(resolve => setTimeout(resolve, 50));
            }
        } finally {
            if (isMounted.current) setIsCreating(false);
        }
    }, []);
    return { isCreating, create };
}
