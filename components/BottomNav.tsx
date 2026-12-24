import React from 'react';
import { ListTodo, Repeat } from 'lucide-react';
import type { View } from '../types';
import BarColor from './BarColor';
import { useStore } from '../context/AppContext';

const TABS = [{ view: 'tasks', icon: ListTodo }, { view: 'habits', icon: Repeat }] as const;

/** Switch between tasks and habits, when they do not share one feed. */
export default function BottomNav({ activeView, navigateTo }: { activeView: View; navigateTo: (view: View) => void }) {
    const { user } = useStore();
    return <nav className="fd-nav" aria-label="main">
        <BarColor color="transparent" bottom="var(--color-surface-container)" />
        {TABS.map(({ view, icon: Icon }) => <button key={view} type="button" aria-current={activeView === view ? 'page' : undefined} onClick={() => navigateTo(user ? view : 'login')}>
            <span><Icon size={24} aria-hidden="true" /></span>{view}
        </button>)}
    </nav>;
}
