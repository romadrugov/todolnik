import React from 'react';
import { Check, ChevronLeft, ChevronRight, Moon, X } from 'lucide-react';
import type { Habit } from '../../types';
import { daysSinceWeekStart, getDayOfWeekAbbr, getMultipleWeeks, getToday, toLocalISOString } from '../../utils/dateUtils';
import { weeklyHabitDates } from '../../utils/habitSchedule';
import type { getChallenge } from '../../utils/habitChallenge';
import { daysWord, formatAmount, habitDay, habitNote, habitStreak, shortAmount } from './habitDay';

/** Marks the slip of an avoid habit: somebody losing the ground, and sitting on it once it has happened. */
export const SlipButton = ({ habit, isSlip, isBig, disabled, onTap }: { habit: Habit; isSlip: boolean; isBig?: boolean; disabled?: boolean; onTap: () => void }) => {
    const label = isSlip ? 'unmark slip' : 'mark slip';
    return <button type="button" className={`fd-slip ${isBig ? 'is-big' : ''}`} disabled={disabled} aria-pressed={isSlip} aria-label={`${label}: ${habit.title}`} title={label} onClick={onTap}>
        {/* A new element for each state, so the figure tumbles every time. */}
        {isSlip ? <svg key="down" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="11" cy="10.5" r="3.8" />
            <path d="M11.5 17L13 25.5L20 20.5L25 26H28.5M11.5 18L6 25.5" />
            <path className="is-thin" d="M3.5 7.5L5 8.5M9 2.5L9.5 4M16 3.5L15 5" />
        </svg> : <svg key="up" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="8.5" cy="7" r="3.8" />
            <path d="M11 12.5L15.5 19.5L21.5 17.5L27.5 11.5M15.5 19.5L21 23L27 22.5M11 12.5L17.5 11.5L20.5 6M11 12.5L6.5 16.5L3.5 21.5" />
            <path className="is-thin" d="M8 28.5H24" />
        </svg>}
    </button>;
};

type ChallengeDay = { day: number; total: number } | null;
/** The streak of a habit; during a challenge, its day instead: the two would mostly say the same. */
export const StreakFlame = ({ streak, challenge }: { streak: number; challenge: ChallengeDay }) => !challenge && streak < 1 ? null
    : <span className="fd-flame fd-num" role="img" aria-label={challenge ? `day ${challenge.day} of ${challenge.total}` : `${streak} ${daysWord(streak)} in a row`}>
        🔥 {challenge ? `day ${challenge.day}/${challenge.total}` : streak}
    </span>;
/** The same in the middle of a round shape. The streak view does without the flame: there the number is all there is. */
export const FlameCount = ({ streak, challenge, hasFlame = true }: { streak: number; challenge: ChallengeDay; hasFlame?: boolean }) => <span className={challenge && challenge.total > 99 ? 'fd-count is-long' : 'fd-count'}>
    {(hasFlame || challenge) && <small>{hasFlame && '🔥'}{hasFlame && challenge && ' '}{challenge && 'day'}</small>}
    <span data-streak-count>{challenge ? `${challenge.day}/${challenge.total}` : streak}</span>
    {!challenge && <small>{daysWord(streak)}</small>}
</span>;

/** What a tap on the day of a habit does. */
const tapLabel = (habit: Habit, day: ReturnType<typeof habitDay>) => habit.type === 'avoid' && !day.isGoal ? (day.isSlip ? 'unmark slip' : 'mark slip')
    : !day.isCounted ? (day.isDone ? 'mark as not completed' : 'mark as completed') : 'update progress';

/** The round button of a habit: water rises in it until the day is done. */
export function HabitDrop({ habit, date, size = '', challenge = null, onTap }: {
    habit: Habit; date: string; size?: '' | 'is-big' | 'is-mini';
    challenge?: ChallengeDay; onTap?: () => void;
}) {
    const day = habitDay(habit, date);
    const isAvoid = habit.type === 'avoid';
    // An avoid habit is a success from the start of the day until a slip.
    const isFull = isAvoid ? !day.isGoal && day.isScheduled && date <= getToday() && !day.isSlip : day.isDone;
    const shape = day.isSlip ? 'shape-circle' : isFull ? (isAvoid ? 'shape-sunny' : 'shape-burst') : day.fraction > 0 ? 'shape-cookie' : 'shape-circle';
    const streak = isAvoid && !day.isGoal ? habitStreak(habit, date) : 0;
    /** The sheets show how much more than the goal was done, the cards only that it is done. */
    const isOver = size === 'is-big' && day.isCounted && day.value > day.target;
    const icon = size === 'is-big' ? 52 : size === 'is-mini' ? 22 : 32;
    const action = tapLabel(habit, day);
    const amount = size === 'is-big' ? formatAmount : shortAmount;
    const isLong = day.isCounted && Math.max(amount(day.value).length, size === 'is-mini' ? 0 : amount(day.target).length) > 4;
    return <button type="button" className={`fd-drop fd-num ${isLong ? 'is-long' : ''} ${shape} ${isFull ? 'is-full' : ''} ${day.isSlip ? 'is-slip' : ''} ${size}`}
        disabled={!day.canEdit || !onTap} aria-label={`${action}: ${habit.title}, ${day.isCounted ? `${day.value} of ${day.target}, ` : ''}${habitNote(habit, date)}`}
        onClick={event => { event.stopPropagation(); onTap?.(); }}>
        <span className="fd-liquid" style={{ top: `${104 - day.fraction * 96}%` }} />
        {!day.isScheduled ? <Moon size={icon - 6} aria-hidden="true" />
            : isAvoid && !day.isGoal ? size === 'is-mini' ? <span>{streak}</span> : <FlameCount streak={streak} challenge={challenge} />
                : isFull && !isOver ? <Check size={icon} strokeWidth={2.5} aria-hidden="true" />
                    : day.isCounted ? <span>{amount(day.value)}{size !== 'is-mini' && <small>of {amount(day.target)}{day.unit === 'min' ? ' min' : ''}</small>}</span>
                        : <Check size={icon} strokeWidth={2.5} aria-hidden="true" className="fd-open-mark" />}
    </button>;
}

function dayLabel(habit: Habit, date: string, day: ReturnType<typeof habitDay>): string {
    const name = getDayOfWeekAbbr(date);
    if (day.isAutomatic) return `Automatic progress for ${name}`;
    if (day.isGoal) return `Update goal progress for ${name}`;
    if (habit.type === 'avoid') return `${day.isSlip ? 'Unmark' : 'Mark'} slip for ${name}`;
    if (day.isCounted) return day.isDone ? `Reset progress for ${name}` : `Mark completion ${day.value + 1} of ${day.target} for ${name}`;
    return `Mark as ${day.isDone ? 'not completed' : 'completed'} for ${name}`;
}

/** Scheduled days of a week; days done in a row grow together. */
export function HabitWeek({ habit, days, date, onDay }: { habit: Habit; days: string[]; date: string; onDay?: (date: string) => void }) {
    const today = getToday();
    const states = days.map(day => habitDay(habit, day, today));
    return <div className="fd-week">
        {days.map((day, i) => {
            const state = states[i];
            const classes = ['fd-day fd-num', state.isDone && 'is-done', state.isSlip && 'is-slip', day === date && 'is-current',
                state.isDone && states[i - 1]?.isDone && 'is-left', state.isDone && states[i + 1]?.isDone && 'is-right'].filter(Boolean).join(' ');
            return <div key={day} data-weekly-date={day}>
                <span className="fd-week-label">{getDayOfWeekAbbr(day).slice(0, 2).toLowerCase()}</span>
                <button type="button" className={classes} aria-label={dayLabel(habit, day, state)} aria-current={day === date ? 'date' : undefined}
                    disabled={!state.canEdit || !onDay} onClick={event => { event.stopPropagation(); onDay?.(day); }}>
                    <b aria-hidden="true">{!state.isDone && !state.isSlip && state.fraction > 0 && <i style={{ height: `${state.fraction * 100}%` }} />}</b>
                    <span>{state.isSlip ? <X size={20} strokeWidth={3} aria-hidden="true" /> : Number(day.slice(8))}</span>
                </button>
            </div>;
        })}
    </div>;
}

const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toLowerCase();
export const weekName = (week: string[]) => week.includes(getToday()) ? 'this week' : `${shortDate(week[0])} – ${shortDate(week[6])}`;

export function HabitWeeks({ habit, count, date, onDay }: { habit: Habit; count: 1 | 2 | 3 | 4; date: string; onDay?: (date: string) => void }) {
    const weeks = getMultipleWeeks(count, date).map(week => ({ week, days: weeklyHabitDates(habit, week, date) })).filter(({ days }) => days.length > 0);
    if (!weeks.length) return <p className="fd-note">no scheduled days</p>;
    return <div className="fd-weeks">
        {weeks.map(({ week, days }) => <div key={week[0]}>
            {count > 1 && <p className="fd-note">{weekName(week)}</p>}
            <HabitWeek habit={habit} days={days} date={date} onDay={onDay} />
        </div>)}
    </div>;
}

/** Days of a month up to today, or null when the habit had none. */
export function monthRate(habit: Habit, month: string): number | null {
    const today = getToday();
    let planned = 0, done = 0;
    for (const date of monthDays(month)) {
        const day = habitDay(habit, date, today);
        // Today counts once it is decided.
        if (!day.isScheduled || date > today || (date === today && !day.isDone && !day.isSlip)) continue;
        planned++;
        if (day.isDone) done++;
    }
    return planned ? Math.round(100 * done / planned) : null;
}
const monthDays = (month: string) => {
    const [year, index] = month.split('-').map(Number);
    return Array.from({ length: new Date(year, index, 0).getDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};
export const shiftMonth = (month: string, by: number) => {
    const [year, index] = month.split('-').map(Number);
    return toLocalISOString(new Date(year, index - 1 + by, 1)).slice(0, 7);
};

/** Move through periods: a caption between two arrows. */
export const PeriodNav = ({ name, unit, onPrevious, onNext }: { name: string; unit: string; onPrevious?: () => void; onNext?: () => void }) => <div className="fd-month-nav">
    <button type="button" className="fd-icon" aria-label={`previous ${unit}`} disabled={!onPrevious} onClick={event => { event.stopPropagation(); onPrevious?.(); }}><ChevronLeft size={20} aria-hidden="true" /></button>
    <span>{name}</span>
    <button type="button" className="fd-icon" aria-label={`next ${unit}`} disabled={!onNext} onClick={event => { event.stopPropagation(); onNext?.(); }}><ChevronRight size={20} aria-hidden="true" /></button>
</div>;

export function HabitMonth({ habit, month, onMonth }: { habit: Habit; month: string; onMonth: (month: string) => void }) {
    const today = getToday();
    const days = monthDays(month);
    const rate = monthRate(habit, month);
    const [year] = month.split('-');
    const name = new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long' }).toLowerCase() + (year === today.slice(0, 4) ? '' : ` ${year}`);
    return <>
        <PeriodNav name={rate === null ? name : `${name}, ${rate}%`} unit="month"
            onPrevious={month > habit.startDate.slice(0, 7) ? () => onMonth(shiftMonth(month, -1)) : undefined}
            onNext={month < today.slice(0, 7) ? () => onMonth(shiftMonth(month, 1)) : undefined} />
        <div className="fd-month">
            {days.map((date, i) => {
                const day = habitDay(habit, date, today);
                const state = day.isDone ? 'done' : day.isSlip ? 'slip' : !day.isScheduled ? 'rest' : date > today ? 'ahead' : 'open';
                return <span key={date} title={`${date}: ${state === 'open' ? habitNote(habit, date, today) : state}`}
                    className={`fd-shape ${day.isDone ? 'shape-cookie is-done' : day.isSlip ? 'shape-circle is-slip' : 'shape-circle'} ${date === today ? 'is-now' : ''} ${state === 'rest' || state === 'ahead' ? 'is-rest' : ''}`}
                    style={i === 0 ? { gridColumnStart: daysSinceWeekStart(new Date(`${date}T12:00:00`)) + 1 } : undefined}>{day.isSlip ? <X size={18} strokeWidth={3} role="img" aria-label={`${i + 1}, slip`} /> : i + 1}</span>;
            })}
        </div>
    </>;
}

const PATH = 'M6 22L12 22L18 22L24 22L30 22L36 22L42 22L48 22L54 22L60 22L66 22L72 22L78 22L84 22L90 22L96 22L102 22L108 22L114 22L120 22L126 22L132 22L138 22L144 22L150 22L156 22L162 22L168 22L174 22L180 22L186 22L192 22L198 22L204 22L210 22L216 22L222 22L228 22L234 22L240 22L246 22L252 22L258 22L264 22L270 22L276 22L282 22L288 22L294 22L300 22L305.1 22.3L311 24.7L315.8 29.1L318.9 35.2L320 42L318.9 48.8L315.8 54.9L311 59.3L305.1 61.7L302 62L296 62L290 62L284 62L278 62L272 62L266 62L260 62L254 62L248 62L242 62L236 62L230 62L224 62L218 62L212 62L206 62L200 62L194 62L188 62L182 62L176 62L170 62L164 62L158 62L152 62L146 62L140 62L134 62L128 62L122 62L116 62L110 62L104 62L98 62L92 62L86 62L80 62L74 62L68 62L62 62L56 62L50 62L44 62L38 62L32 62L26 62L20.9 62.3L15 64.7L10.2 69.1L7.1 75.2L6 82L7.1 88.8L10.2 94.9L15 99.3L20.9 101.7L24 102L30 102L36 102L42 102L48 102L54 102L60 102L66 102L72 102L78 102L84 102L90 102L96 102L102 102L108 102L114 102L120 102L126 102L132 102L138 102L144 102L150 102L156 102L162 102L168 102L174 102L180 102L186 102L192 102L198 102L204 102L210 102L216 102L222 102L228 102L234 102L240 102L246 102L252 102L258 102L264 102L270 102L276 102L282 102L288 102';
/** The cookie shape of the app around 0,0, for the finish. */
const COOKIE = 'M0.0 -20.0L1.3 -19.8L2.5 -19.1L3.6 -18.2L4.7 -17.5L5.8 -17.0L7.0 -16.9L8.4 -16.9L9.8 -16.9L11.1 -16.6L12.2 -15.8L12.9 -14.8L13.4 -13.4L13.8 -12.1L14.3 -11.0L15.0 -10.0L16.0 -9.2L17.2 -8.5L18.2 -7.6L18.9 -6.4L19.2 -5.2L19.0 -3.8L18.6 -2.4L18.2 -1.2L18.0 0.0L18.2 1.2L18.6 2.4L19.0 3.8L19.2 5.2L18.9 6.4L18.2 7.6L17.2 8.5L16.0 9.2L15.0 10.0L14.3 11.0L13.8 12.1L13.4 13.4L12.9 14.8L12.2 15.8L11.1 16.6L9.8 16.9L8.4 16.9L7.0 16.9L5.8 17.0L4.7 17.5L3.6 18.2L2.5 19.1L1.3 19.8L0.0 20.0L-1.3 19.8L-2.5 19.1L-3.6 18.2L-4.7 17.5L-5.8 17.0L-7.0 16.9L-8.4 16.9L-9.8 16.9L-11.1 16.6L-12.2 15.8L-12.9 14.8L-13.4 13.4L-13.8 12.1L-14.3 11.0L-15.0 10.0L-16.0 9.2L-17.2 8.5L-18.2 7.6L-18.9 6.4L-19.2 5.2L-19.0 3.8L-18.6 2.4L-18.2 1.2L-18.0 0.0L-18.2 -1.2L-18.6 -2.4L-19.0 -3.8L-19.2 -5.2L-18.9 -6.4L-18.2 -7.6L-17.2 -8.5L-16.0 -9.2L-15.0 -10.0L-14.3 -11.0L-13.8 -12.1L-13.4 -13.4L-12.9 -14.8L-12.2 -15.8L-11.1 -16.6L-9.8 -16.9L-8.4 -16.9L-7.0 -16.9L-5.8 -17.0L-4.7 -17.5L-3.6 -18.2L-2.5 -19.1L-1.3 -19.8Z';
const POINTS = PATH.slice(1).split('L').map(point => point.split(' ').map(Number));
/** The place on the way after a share of its length, from 0 to 1. */
function pointAt(share: number): [number, number] {
    const steps = POINTS.slice(1).map(([x, y], i) => Math.hypot(x - POINTS[i][0], y - POINTS[i][1]));
    let left = share * steps.reduce((sum, step) => sum + step, 0);
    const i = steps.findIndex(step => { if (left <= step) return true; left -= step; return false; });
    if (i < 0) return POINTS[POINTS.length - 1] as [number, number];
    const [[fromX, fromY], [toX, toY]] = [POINTS[i], POINTS[i + 1]];
    return [fromX + (toX - fromX) * left / steps[i], fromY + (toY - fromY) * left / steps[i]];
}
const TODAY_LABEL = { counted: 'today counted', open: 'today still open', slip: 'slip today' };

/** Today on the way, and the button that marks it: a dot or a cross for an avoid habit, a tick for the others. */
function PathDay({ habit, date, state, onTap }: { habit: Habit; date: string; state: keyof typeof TODAY_LABEL; onTap?: () => void }) {
    const day = habitDay(habit, date);
    const isAvoid = habit.type === 'avoid';
    const mark = <span>{state === 'slip' ? <X size={24} strokeWidth={3.2} aria-hidden="true" /> : isAvoid ? <i /> : <Check size={22} strokeWidth={3.2} aria-hidden="true" />}</span>;
    if (!onTap || !day.canEdit) return mark;
    const label = tapLabel(habit, day);
    return <button type="button" title={label} aria-label={`${label}: ${habit.title}, ${day.isCounted ? `${day.value} of ${day.target}, ` : ''}${habitNote(habit, date)}`}
        aria-pressed={day.isGoal || day.isCounted ? undefined : isAvoid ? day.isSlip : day.isDone} onClick={onTap}>{mark}</button>;
}

/** The way to the goal, which is the number of days: a dot for a day, or for a week when there are too many. With a habit, its day stands out and can be tapped. */
export function ChallengePath({ completed, total, today, habit, date = getToday(), isAhead, onTap }: {
    completed: number; total: number; today?: NonNullable<ReturnType<typeof getChallenge>>['today'];
    habit?: Habit; date?: string; /** The day has not come yet: only its place is shown. */ isAhead?: boolean; onTap?: () => void;
}) {
    const length = Math.max(1, total - 1);
    // The way is walked up to a slip as well.
    const walked = Math.min(today?.state === 'slip' ? today.number : completed, total) - 1;
    const place = today && pointAt((today.number - 1) / length);
    // The last day stops short of the finish, not on top of it.
    if (place && place[1] > 101) place[0] = Math.min(place[0], 266);
    const state = !today ? '' : isAhead ? ', next day' : `, ${TODAY_LABEL[today.state]}`;
    return <div className="fd-way">
        <svg className="fd-path" viewBox="-2 0 330 120" role="img" aria-label={`${completed} of ${total} days${state}`}>
            <path d={PATH} />
            {walked >= 0 && <path className="is-walked" d={PATH} pathLength={length} strokeDasharray={`${walked} ${length + 1}`} />}
            <path className="is-days" d={PATH} pathLength={length} strokeDasharray={`0 ${total > 60 ? 7 : 1}`} />
            <g className={`is-goal fd-num ${total > 99 ? 'is-long' : ''}`} transform="translate(306 102)">
                <path className="is-gap" d={COOKIE} />
                <path d={COOKIE} />
                <text y={total > 99 ? 4.5 : 5.5} textAnchor="middle">{total}</text>
            </g>
        </svg>
        {place && habit && <div className={`fd-way-day is-${isAhead ? 'ahead' : today!.state}`} style={{ left: `${(place[0] + 2) / 3.3}%`, top: `${place[1] / 1.2}%` }}>
            {isAhead ? <span /> : <PathDay habit={habit} date={date} state={today!.state} onTap={onTap} />}
        </div>}
    </div>;
}
