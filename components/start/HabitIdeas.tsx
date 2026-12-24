import React from 'react';
import { Plus } from 'lucide-react';
import { feedTone } from '../../utils/listColors';
import { HABIT_IDEAS, type HabitIdea } from './starters';

/** Habits to begin with. Each opens the form already filled in. */
export default function HabitIdeas({ onPick }: { onPick: (idea?: HabitIdea) => void }) {
    return <div className="st-habits" role="group" aria-label="habit ideas">
        {HABIT_IDEAS.map(({ icon: Icon, shape, habit }) => <button key={habit.title} type="button" className={`${feedTone(habit.color)} st-habit`} onClick={() => onPick(habit)}>
            <span className={`fd-shape ${shape}`} aria-hidden="true"><Icon size={20} /></span>{habit.title}
        </button>)}
        <button type="button" className="st-habit is-own" onClick={() => onPick()}>
            <span className="fd-shape shape-circle" aria-hidden="true"><Plus size={20} /></span>your own
        </button>
    </div>;
}
