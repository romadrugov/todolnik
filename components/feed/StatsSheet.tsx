import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useStore } from '../../context/AppContext';
import type { Habit } from '../../types';
import { daysSinceWeekStart, getDayOfWeekAbbr, getToday, orderWeekdays } from '../../utils/dateUtils';
import { getChallenge } from '../../utils/habitChallenge';
import { feedTone } from '../../utils/listColors';
import { dayCounter, firstDay, habitStat, isFull, listStats, periodDays, periodStart, rate, shiftPeriod, sumDays, type DayStat, type Period } from '../../utils/stats';
import { Eater } from './DotEater';
import { formatAmount, habitStreak } from './habitDay';
import { HabitMonth, PeriodNav, StreakFlame } from './HabitParts';
import Sheet from './Sheet';
import { Chevron, Fold } from './ui';
import './stats.css';

const PERIODS: Period[] = ['week', 'month', 'year'];
const words = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', options).toLowerCase();

function periodName(period: Period, start: string, today: string): string {
    if (period === 'year') return start.slice(0, 4);
    if (period === 'month') return words(start, { month: 'long', ...(start.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });
    if (start === periodStart('week', today)) return 'this week';
    const days = periodDays('week', start);
    return `${words(days[0], { month: 'short', day: 'numeric' })} – ${words(days[6], { month: 'short', day: 'numeric' })}`;
}
/** "in november", "last week". */
const before = (period: Period, start: string, today: string) => period === 'week'
    ? start === shiftPeriod('week', periodStart('week', today), -1) ? 'last week' : 'the week before' : `in ${periodName(period, start, today)}`;

const dayText = (day: DayStat, today: string) => day.date > today ? 'still ahead' : day.total ? `${day.done} of ${day.total} done` : 'nothing was planned';

/** A month as a field of dots: full days are cookies, the eater stands on today, and what is ahead is still to be eaten. */
function Month({ days, selected, onSelect }: { days: DayStat[]; selected: string; onSelect: (date: string) => void }) {
    const today = getToday();
    return <div className="sx-month">
        {orderWeekdays(['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su']).map(name => <small key={name} aria-hidden="true">{name}</small>)}
        {days.map((day, i) => {
            const isAhead = day.date > today, isToday = day.date === today, full = isFull(day);
            return <button key={day.date} type="button" disabled={isAhead} aria-pressed={day.date === selected} aria-label={`${words(day.date, { month: 'long', day: 'numeric' })}: ${dayText(day, today)}`}
                onClick={() => onSelect(day.date)} style={i ? undefined : { gridColumnStart: daysSinceWeekStart(new Date(`${day.date}T12:00:00`)) + 1 }}>
                {isAhead ? <i /> : isToday ? <Eater /> : <span className={`fd-shape fd-num ${full ? 'shape-cookie is-full' : 'shape-circle'} ${day.total ? '' : 'is-free'}`}>
                    {!full && day.done > 0 && <b style={{ height: `${100 * day.done / day.total}%` }} />}<span>{i + 1}</span>
                </span>}
            </button>;
        })}
    </div>;
}

type Bar = { key: string; name: string; label: string; share: number | null; isNow: boolean; isAhead: boolean };
/** Days of a week or months of a year. A bar that has not come yet is a dot. */
const Bars = ({ bars, selected, onSelect }: { bars: Bar[]; selected?: string; onSelect: (key: string) => void }) => <div className="sx-bars">
    {bars.map(bar => <button key={bar.key} type="button" disabled={bar.share === null} aria-pressed={selected === undefined ? undefined : bar.key === selected} aria-label={bar.label} title={bar.label} onClick={() => onSelect(bar.key)}>
        <span className={bar.isAhead ? 'is-ahead' : bar.share === null ? 'is-none' : ''}>{bar.share !== null && <b style={{ height: `${bar.share}%` }} />}</span>
        <small className={bar.isNow ? 'is-now' : ''}>{bar.name}</small>
    </button>)}
</div>;

function HabitRow({ habit, dates, month }: { habit: Habit; dates: string[]; month: string }) {
    const [open, setOpen] = useState(false);
    const [shown, setShown] = useState(month);
    const today = getToday();
    const stat = habitStat(habit, dates, today);
    const challenge = getChallenge(habit, today);
    const share = rate(stat);
    return <div className={`sx-row ${feedTone(habit.color)}`}>
        <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setShown(month); }}>
            <span className="sx-name"><span className="user-text">{habit.title}</span>
                <StreakFlame streak={habitStreak(habit, today, today)} challenge={challenge && !challenge.isCompleted ? challenge : null} />
                <Chevron open={open} size={20} /></span>
            <span className="sx-line"><i><b style={{ width: `${share ?? 0}%` }} /></i>
                <span>{share === null ? 'no days yet' : habit.type === 'avoid' ? stat.slips ? `${stat.slips} ${stat.slips === 1 ? 'slip' : 'slips'}` : 'no slips' : `${stat.done} of ${stat.total}`}</span></span>
        </button>
        <Fold open={open}><div className="sx-habit-month"><HabitMonth habit={habit} month={shown} onMonth={setShown} /></div></Fold>
    </div>;
}

/** The whole picture instead of one day: opened by a tap on the progress of the day. */
export default function StatsSheet({ onDay, onClose }: { onDay: (date: string) => void; onClose: () => void }) {
    const { tasks, lists, habits, user } = useStore();
    const today = getToday();
    const [period, setPeriod] = useState<Period>('month');
    const [start, setStart] = useState(() => periodStart('month', today));
    const [selected, setSelected] = useState(today);
    const count = useMemo(() => dayCounter(tasks, lists, habits, user?.id), [tasks, lists, habits, user?.id, today]);
    const first = useMemo(() => firstDay(tasks, habits), [tasks, habits]);

    const go = (next: Period, date: string) => {
        const from = periodStart(next, date), days = periodDays(next, from);
        setPeriod(next);
        setStart(from);
        setSelected(days.includes(today) ? today : days[days.length - 1]);
    };
    const dates = useMemo(() => periodDays(period, start), [period, start]);
    const days = dates.map(count);
    const sum = sumDays(days, today);
    const share = rate(sum);
    const previous = shiftPeriod(period, start, -1);
    const last = start > first ? rate(sumDays(periodDays(period, previous).map(count), today)) : null;
    const change = share === null || last === null ? '' : share === last ? `the same as ${before(period, previous, today)}` : `${share > last ? 'up' : 'down'} from ${last}% ${before(period, previous, today)}`;
    const day = count(selected);
    const busyLists = useMemo(() => listStats(tasks, lists, dates), [tasks, lists, dates]);
    const mostDone = busyLists[0]?.done ?? 1;
    const shownHabits = habits.filter(habit => habit.startDate <= dates[dates.length - 1]).sort((a, b) => a.position - b.position);
    /** The calendar of a habit opens on the month in question. */
    const month = (dates[dates.length - 1] > today ? today : dates[dates.length - 1]).slice(0, 7);

    return <Sheet label="my progress" className="sx-sheet fd-tone tone-primary" onClose={onClose}>{close => <>
        <h2>my progress</h2>
        <div className="fd-group" role="group" aria-label="period">
            {PERIODS.map(name => <button key={name} type="button" aria-pressed={name === period} onClick={() => go(name, selected)}>{name}</button>)}
        </div>
        <div className="sx-columns">
            <div>
                <section className="sx-hero">
                    <PeriodNav name={periodName(period, start, today)} unit={period} onPrevious={start > first ? () => go(period, previous) : undefined}
                        onNext={shiftPeriod(period, start, 1) <= today ? () => go(period, shiftPeriod(period, start, 1)) : undefined} />
                    <div className="sx-total"><b className="fd-num">{share === null ? '–' : `${share}%`}</b>
                        <span>{share === null ? dates.includes(today) ? 'nothing done yet' : 'nothing was planned' : `${formatAmount(sum.done)} of ${formatAmount(sum.total)} done`}{change && <small>{change}</small>}</span></div>
                    {period === 'month' ? <Month days={days} selected={selected} onSelect={setSelected} />
                        : period === 'week' ? <Bars selected={selected} onSelect={setSelected} bars={days.map(item => ({
                            key: item.date, name: getDayOfWeekAbbr(item.date).slice(0, 2).toLowerCase(), isNow: item.date === today, isAhead: item.date > today, share: item.date > today ? null : rate(item) ?? 0, label: `${words(item.date, { weekday: 'long' })}: ${dayText(item, today)}`,
                        }))} />
                            : <Bars onSelect={key => go('month', key)} bars={Array.from({ length: 12 }, (_, i) => shiftPeriod('month', start, i)).map(key => {
                                const part = rate(sumDays(days.filter(item => item.date.startsWith(key.slice(0, 7))), today));
                                return { key, name: words(key, { month: 'narrow' }), isNow: today.startsWith(key.slice(0, 7)), isAhead: key > today, share: part, label: `${words(key, { month: 'long' })}: ${part === null ? 'nothing' : `${part}% done`}` };
                            })} />}
                    {period === 'year' ? <p className="sx-hint">tap a month to look closer</p> : <div className="sx-day" aria-live="polite">
                        <span><b>{selected === today ? 'today' : words(selected, { weekday: 'long', month: 'short', day: 'numeric' })}</b>{dayText(day, today)}</span>
                        {selected <= today && <button type="button" className="fd-pill" onClick={() => close(() => onDay(selected))}>open<ArrowRight size={18} aria-hidden="true" /></button>}
                    </div>}
                </section>
                <div className="fd-stats">
                    <div><b className="fd-num">{sum.active ? (sum.done / sum.active).toFixed(1) : '–'}</b>done a day</div>
                    <div><b className="fd-num">{sum.full}</b>full {sum.full === 1 ? 'day' : 'days'}</div>
                    <div><b className="fd-num">{sum.bestRun}</b>full in a row</div>
                </div>
            </div>
            <div>
                {shownHabits.length > 0 && <><h3>habits</h3><div className="sx-rows">{shownHabits.map(habit => <HabitRow key={`${habit.id} ${start} ${period}`} habit={habit} dates={dates} month={month} />)}</div></>}
                {busyLists.length > 0 && <><h3>tasks done</h3><div className="sx-rows">{busyLists.map(({ list, done }) => <div key={list.id} className={`sx-row ${feedTone(list.color)}`}><div>
                    <span className="sx-name"><span className="user-text">{list.name}</span></span>
                    <span className="sx-line"><i><b style={{ width: `${100 * done / mostDone}%` }} /></i><span>{formatAmount(done)}</span></span>
                </div></div>)}</div></>}
            </div>
        </div>
    </>}</Sheet>;
}
