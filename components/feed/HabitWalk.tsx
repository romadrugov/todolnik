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
                {day.isDone ? <g>
                    <path d="M16.5 30L13 43M19.5 30L23 43" />
                    <path className="is-body" d="M18 19V29" />
                    <path className="fd-walk-hand" d="M16 19L8.5 16.5L5.5 9" />
                    <g className="fd-walk-flag">
                        <path className="is-pole" d="M30 13V-13" />
                        <path className="is-cloth" d="M30.5 -13C34 -16 38 -10 43 -13V-3C38 0 34 -6 30.5 -3Z" />
                        <path d="M20 19L27.5 16.5L30 9" />
                    </g>
                    <circle cx="18" cy="7.5" r="7" />
                    <circle className="is-eyes" cx="15.4" cy="6.3" r="1.1" /><circle className="is-eyes" cx="20.6" cy="6.3" r="1.1" />
                    <path className="is-face" d="M14.8 9.3Q18 12.8 21.2 9.3" />
                </g> : <g>
                    <path className="is-arm is-back" d="M18 16L14 22L17 27" />
                    <path className="is-leg is-back" d="M17 27L18.5 35L15 43" />
                    <path className="is-leg" d="M17 27L18.5 35L15 43" />
                    <path className="is-body" d="M18.5 16L17 27" />
                    <path className="is-arm" d="M18 16L14 22L17 27" />
                    <circle cx="20" cy="6.5" r="5" />
                </g>}
            </svg>
        </div>
    </div>;
}
