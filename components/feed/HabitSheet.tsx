import React, { useState } from 'react';
import { CalendarDays, CalendarRange, Flame, Minus, PanelTop, Plus, Route, Square, type LucideIcon } from 'lucide-react';
import type { Habit } from '../../types';
import type { HabitDisplay } from '../../utils/unifiedHome';
import { getMultipleWeeks, getToday, toLocalISOString } from '../../utils/dateUtils';
import { getBestStreak, type getChallenge } from '../../utils/habitChallenge';
import { weeklyHabitDates } from '../../utils/habitSchedule';
import EditDelete from './EditDelete';
import { HabitWalk } from './HabitWalk';
import Sheet from './Sheet';
import { HabitDrop, HabitWeek, monthRate, PeriodNav, SlipButton, StreakFlame, weekName } from './HabitParts';
import { goalStep, habitDay, habitNote, habitStreak } from './habitDay';

const VIEWS: { view: HabitDisplay['view']; name: string; icon: LucideIcon }[] = [
    { view: 'Today', name: 'today', icon: PanelTop }, { view: 'Tile', name: 'tile', icon: Square }, { view: 'Weekly', name: 'week', icon: CalendarRange },
    { view: 'Overall', name: 'month', icon: CalendarDays }, { view: 'Streak', name: 'streak', icon: Flame }, { view: 'Challenge', name: 'challenge', icon: Route },
];
const shiftWeek = (date: string, by: number) => {
    const next = new Date(`${date}T12:00:00`);
    next.setDate(next.getDate() + by * 7);
    return toLocalISOString(next);
};
/** Everything about one habit: opened by a tap on its card. Absent handlers hide their buttons. */
export default function HabitSheet({ habit, date, tone, display, challenge, won, onClose, onTap, onStep, onDay, onDisplay, onEdit, onDelete }: {
    habit: Habit; date: string; tone: string; display: HabitDisplay; challenge: ReturnType<typeof getChallenge>; won: React.ReactNode; onClose: () => void;
    onTap?: () => void; onStep?: (by: number) => void; onDay?: (date: string) => void;
    onDisplay?: (display: HabitDisplay) => void; onEdit?: () => void; onDelete?: () => void;
}) {
    const [weekOf, setWeekOf] = useState(date);
    const today = getToday();
    const day = habitDay(habit, date, today);
    const week = getMultipleWeeks(1, weekOf)[0];
    // A week ahead stays in reach when it was opened in the calendar.
    const lastWeek = getMultipleWeeks(1, date > today ? date : today)[0];
    const days = weeklyHabitDates(habit, week, weekOf);
    const rate = monthRate(habit, (date < today ? date : today).slice(0, 7));
    const step = day.isGoal ? goalStep(habit) : 1;
    const isAvoidToggle = habit.type === 'avoid' && !day.isGoal;
    const underway = challenge && !challenge.isCompleted ? challenge : null;

    return <Sheet label={habit.title} className={tone} onClose={onClose}
        footer={(onEdit || onDelete) && (close => <EditDelete close={close} onEdit={onEdit} onDelete={onDelete} />)}>{close => {
        // Goal editors open instead of the sheet, which comes back after them.
        const tap = onTap && (() => (day.isGoal ? close(onTap) : onTap()));
        return <>
            <div>
                <h2 className="user-text">{habit.title}</h2>
                <p className="fd-note user-text">{habitNote(habit, date, today)}</p>
                {/* An avoid habit has it in the round button. */}
                {underway && !(isAvoidToggle && day.isScheduled) && <p className="pt-2"><StreakFlame streak={0} challenge={underway} /></p>}
            </div>
            {habit.details && <p className="user-text whitespace-pre-line break-words">{habit.details}</p>}
            {day.isAutomatic && day.isGoal ? <HabitWalk habit={habit} date={date} /> : <div className="fd-stepper">
                {day.isCounted && onStep && <button type="button" className="fd-round" aria-label={`minus ${step}`} disabled={!day.canEdit || day.value <= 0} onClick={() => onStep(-step)}><Minus size={26} aria-hidden="true" /></button>}
                <HabitDrop habit={habit} date={date} size="is-big" challenge={underway} onTap={tap} />
                {day.isCounted && onStep && <button type="button" className="fd-round" aria-label={`plus ${step}`} disabled={!day.canEdit || day.isDone} onClick={() => onStep(step)}><Plus size={26} aria-hidden="true" /></button>}
            </div>}
            {day.canEdit && tap && (day.isGoal || isAvoidToggle) && <div className="flex justify-center">
                {isAvoidToggle ? <SlipButton habit={habit} isSlip={day.isSlip} isBig onTap={tap} />
                    : <button type="button" className="fd-pill" onClick={tap}>{habit.goalType === 'time' ? 'open timer' : 'enter a number'}</button>}
            </div>}
            <div className="fd-stats">
                <div><b className="fd-num">{habitStreak(habit, date, today)}</b>in a row</div>
                <div><b className="fd-num">{getBestStreak(habit, today)}</b>best</div>
                <div><b className="fd-num">{rate === null ? '–' : `${rate}%`}</b>this month</div>
            </div>
            {won && <div className="fd-block">{won}</div>}
            <div className="fd-block">
                <PeriodNav name={weekName(week)} unit="week"
                    onPrevious={week[0] > habit.startDate ? () => setWeekOf(shiftWeek(weekOf, -1)) : undefined}
                    onNext={week[0] < lastWeek[0] ? () => setWeekOf(shiftWeek(weekOf, 1)) : undefined} />
                {days.length ? <HabitWeek habit={habit} days={days} date={date} onDay={onDay && (on => (day.isGoal ? close(() => onDay(on)) : onDay(on)))} />
                    : <p className="fd-note text-center">no scheduled days</p>}
            </div>
            {onDisplay && <>
                <h3>display</h3>
                <div className="fd-views" role="group" aria-label="display">
                    {VIEWS.filter(item => item.view !== 'Challenge' || challenge).map(({ view, name, icon: Icon }) =>
                        <button key={view} type="button" aria-pressed={display.view === view} onClick={() => onDisplay({ ...display, view })}><Icon size={24} aria-hidden="true" />{name}</button>)}
                </div>
                {display.view === 'Weekly' && <div className="fd-group" role="group" aria-label="weeks">
                    {([1, 2, 3, 4] as const).map(weeks => <button key={weeks} type="button" aria-pressed={display.weeks === weeks} onClick={() => onDisplay({ ...display, weeks })}>{weeks} {weeks === 1 ? 'week' : 'weeks'}</button>)}
                </div>}
            </>}
        </>;
    }}</Sheet>;
}
