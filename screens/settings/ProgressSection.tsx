import React, { useMemo } from 'react';
import { Flame } from 'lucide-react';
import { useStore } from '../../context/AppContext';
import { useAppSettings } from '../../utils/appSettings';
import { getDayOfWeekAbbr, getToday } from '../../utils/dateUtils';
import { getDayProgress, getProgressStats, getWeekProgress } from '../../utils/dayProgress';
import { SettingsGroup, SettingsHeading, SettingsHint, SettingsRow, SettingsTitle, WavyProgress } from '../../components/settings/ui';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function ProgressSection() {
    const { tasks, lists, habits, user } = useStore();
    const { weekStart } = useAppSettings();
    const date = getToday();
    const today = useMemo(() => getDayProgress(tasks, lists, habits, date, user?.id), [tasks, lists, habits, date, user?.id]);
    const week = useMemo(() => getWeekProgress(tasks, lists, habits, user?.id), [tasks, lists, habits, user?.id, date, weekStart]);
    const stats = useMemo(() => getProgressStats(tasks, habits), [tasks, habits, date]);
    const left = [
        today.openTasks.length && count(today.openTasks.length, 'task'),
        today.openHabits.length && count(today.openHabits.length, 'habit'),
    ].filter(Boolean).join(' and ');

    return <>
        <SettingsTitle>progress</SettingsTitle>
        <div className="set-today">
            <span className="set-sub">today</span>
            <span className="set-today-value">{today.total ? `${today.completed} of ${today.total}` : 'free day'}</span>
            {today.total > 0 && <WavyProgress value={today.fraction} label="done today" />}
            <span className="set-sub">{!today.total ? 'nothing is planned for today' : left ? `${left} left` : 'all done for today'}</span>
        </div>
        <div className="set-cards">
            <div className="set-tile"><span className="set-tile-value">{stats.best}</span><span className="set-sub">{stats.best === 1 ? 'day' : 'days'}, best streak</span></div>
            <div className="set-tile"><span className="set-tile-value">{stats.done}</span><span className="set-sub">done all time</span></div>
        </div>
        <SettingsHeading>this week</SettingsHeading>
        <div className="set-week">
            {week.map(day => {
                const percent = Math.round((day.fraction ?? 0) * 100);
                const name = getDayOfWeekAbbr(day.date);
                return <div key={day.date} className={`set-day ${day.date === date ? 'is-today' : ''}`} role="img"
                    aria-label={`${name}: ${day.fraction === null ? 'not yet' : `${percent}% done`}`}>
                    <div className="set-day-bar"><span style={{ height: `${percent}%` }} /></div>
                    <span>{name}</span>
                </div>;
            })}
        </div>
        <SettingsHeading>running streaks</SettingsHeading>
        {stats.running.length > 0 ? <SettingsGroup>
            {stats.running.map(streak => <SettingsRow key={streak.id} icon={Flame} tone="tertiary"
                title={<span className="user-text">{streak.title}</span>} end={count(streak.days, 'day')} />)}
        </SettingsGroup> : <SettingsHint>complete a habit and its streak will show up here.</SettingsHint>}
    </>;
}
