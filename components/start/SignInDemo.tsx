import React, { useEffect, useState } from 'react';
import { Bell, Repeat } from 'lucide-react';
import type { Habit } from '../../types';
import { getDailyHabitProgress } from '../../utils/dailyHabitProgress';
import { getToday, toLocalISOString } from '../../utils/dateUtils';
import type { HabitCompletionAction } from '../../utils/habitProgress';
import DayProgress from '../feed/DayProgress';
import HabitCard from '../feed/HabitCard';
import { motionAllowed } from '../feed/motion';
import { TaskCheck } from '../feed/ui';
import { HABIT_IDEAS } from './starters';

const TASKS = [
    { title: 'water the plants', icon: Repeat, note: 'every 3 days' },
    { title: 'book the dentist', icon: Bell, note: '12:00', urgency: 'urgent' as const },
];
const TILE = { view: 'Tile', weeks: 1 } as const;
const GLASSES = 4;

/** Two real habits: one to fill up during the day and one that holds by itself. */
function demoHabits(today: string): Habit[] {
    const start = new Date(`${today}T12:00:00`);
    start.setDate(start.getDate() - 12);
    const habit = (title: string, more: Partial<Habit>): Habit => ({
        ...HABIT_IDEAS.find(idea => idea.habit.title === title)!.habit, id: title, position: 0, approach: 'yes_no', challengeMode: false, completedOn: [], startDate: today, ...more,
    });
    return [habit('drink water', { dailyCount: GLASSES, completedOn: [today, today] }), habit('no sweets', { startDate: toLocalISOString(start) })];
}

/** A day of the app to play with on the sign-in screen. It goes on by itself until somebody touches it. */
export default function SignInDemo() {
    const [today] = useState(getToday);
    const [doneTasks, setDoneTasks] = useState<readonly number[]>([0]);
    const [habits, setHabits] = useState(() => demoHabits(today));
    const [isTouched, setIsTouched] = useState(false);

    const toggleTask = (i: number) => setDoneTasks(current => current.includes(i) ? current.filter(item => item !== i) : [...current, i]);
    const markHabit = (id: string, action?: HabitCompletionAction) => setHabits(current => current.map(habit => habit.id !== id ? habit :
        { ...habit, completedOn: action === 'increment' ? [...habit.completedOn, today] : habit.completedOn.length ? [] : [today] }));

    const glasses = habits[0].completedOn.length;
    const nextTask = TASKS.findIndex((_, i) => !doneTasks.includes(i));
    useEffect(() => {
        if (isTouched || (glasses >= GLASSES && nextTask < 0) || !motionAllowed()) return;
        const timer = setTimeout(() => glasses < GLASSES ? markHabit(habits[0].id, 'increment') : toggleTask(nextTask), 1800);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the functions only use what is listed
    }, [glasses, nextTask, isTouched]);

    const habitProgress = getDailyHabitProgress(habits, today);
    const total = TASKS.length + habitProgress.total;
    const left = TASKS.length - doneTasks.length;
    return <div className="st-demo" role="group" aria-label="try it: a day in todolnik" onClickCapture={() => setIsTouched(true)}>
        <DayProgress day="demo" done={doneTasks.length + habitProgress.completed} total={total} value={(doneTasks.length + habitProgress.progress) / total} title="demo progress"
            details={`${doneTasks.length} / ${TASKS.length} tasks · ${habitProgress.completed} / ${habitProgress.total} habits`} />
        <div className="st-demo-habits">
            {habits.map(habit => <HabitCard key={habit.id} habit={habit} display={TILE} date={today} onToggle={(id, _date, action) => markHabit(id, action)} />)}
        </div>
        <div className="fd-tone tone-amber">
            <div className="fd-head st-demo-head">
                <span className="fd-badge fd-shape fd-num user-text shape-cookie" aria-hidden="true">H</span>
                <span className="fd-open"><span className="fd-name">home</span><span className="fd-sub">{left ? `${left} to go` : 'all done'}</span></span>
            </div>
            {TASKS.map(({ title, icon: Icon, note, urgency }, i) => {
                const isDone = doneTasks.includes(i);
                return <div key={title} className="fd-slot"><div className={`fd-task ${isDone ? 'is-done' : ''} ${i === TASKS.length - 1 ? 'is-last' : ''}`}>
                    <div className="fd-row" onClick={() => toggleTask(i)}>
                        <TaskCheck checked={isDone} urgency={urgency} label={title} onToggle={() => toggleTask(i)} />
                        <span className="fd-text"><span className="fd-strike">{title}</span></span>
                        <span className="fd-marks"><span><Icon size={16} aria-hidden="true" />{note}</span></span>
                    </div>
                </div></div>;
            })}
        </div>
    </div>;
}
