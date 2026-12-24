import React from 'react';
import { Flag } from 'lucide-react';
import type { Habit } from '../../types';
import { getToday } from '../../utils/dateUtils';
import { habitDay, formatAmount } from './habitDay';

/** Days of a challenge in the corner of a card: a ring that closes, and the numbers. */
export const ChallengeBadge = ({ completed, total }: { completed: number; total: number }) => <span className="fd-challenge">
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        {completed > 0 && <circle cx="12" cy="12" r="9" pathLength={total} strokeDasharray={`${completed} ${total}`} />}
    </svg>
    <span><b className="fd-num">{completed}</b> of {total} days</span>
</span>;

/** Steps or kilometres that come from the phone: the way to the goal, with somebody walking it. */
export function HabitWalk({ habit, date }: { habit: Habit; date: string }) {
    const day = habitDay(habit, date);
    const unit = day.unit || (habit.healthConnect?.metric === 'distance' ? 'km' : 'steps');
    const isWalking = date === getToday() && day.isScheduled && !day.isDone;
    return <div>
        <p className="fd-walk-count"><b className="fd-num">{formatAmount(day.value)}</b> of {formatAmount(day.target)} {unit}</p>
        <div className={`fd-walk ${isWalking ? 'is-walking' : ''} ${day.isDone ? 'is-done' : ''}`} style={{ '--way': day.fraction } as React.CSSProperties}
            role="progressbar" aria-label={`${habit.title}: ${formatAmount(day.value)} of ${formatAmount(day.target)}`}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(day.fraction * 100)}>
            <svg className="fd-walk-hills" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 48V30C30 10 62 10 96 30C124 46 150 36 178 20C206 4 236 6 262 24C278 35 290 36 300 32V48Z" />
            </svg>
            {!day.isDone && <Flag className="fd-walk-goal" size={26} strokeWidth={2.5} aria-hidden="true" />}
            <i /><b />
            <svg className="fd-walker" viewBox="0 0 36 46" aria-hidden="true">
                <g>
                    <path className="is-arm is-back" d="M18 16L14 22L17 27" />
                    <path className="is-leg is-back" d="M17 27L18.5 35L15 43" />
                    <path className="is-leg" d="M17 27L18.5 35L15 43" />
                    <path className="is-body" d="M18.5 16L17 27" />
                    {day.isDone ? <g className="fd-walk-flag">
                        <path className="is-pole" d="M26.5 12V-12" />
                        <path className="is-cloth" d="M27 -12C31 -15 35 -9 41 -12V-1C35 2 31 -4 27 -1Z" />
                        <path d="M18 16L24 15L26.5 8" />
                    </g> : <path className="is-arm" d="M18 16L14 22L17 27" />}
                    <circle cx="20" cy="6.5" r="5" />
                </g>
            </svg>
        </div>
    </div>;
}
