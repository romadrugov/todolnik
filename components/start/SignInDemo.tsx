import React, { useEffect, useState } from 'react';
import { Bell, Repeat } from 'lucide-react';
import DayProgress from '../feed/DayProgress';
import { motionAllowed } from '../feed/motion';
import { TaskCheck } from '../feed/ui';

const TASKS = [
    { title: 'water the plants', icon: Repeat, note: 'every 3 days' },
    { title: 'book the dentist', icon: Bell, note: '12:00', urgency: 'urgent' as const },
    { title: 'call grandma', icon: Repeat, note: 'sundays' },
    { title: 'plan the weekend' },
];

/** A day of the app to play with on the sign-in screen. It goes on by itself until somebody touches it. */
export default function SignInDemo() {
    const [done, setDone] = useState<readonly number[]>([0]);
    const [isTouched, setIsTouched] = useState(false);
    useEffect(() => {
        const next = TASKS.findIndex((_, i) => !done.includes(i));
        if (isTouched || next < 0 || !motionAllowed()) return;
        const timer = setTimeout(() => setDone(current => [...current, next]), 2200);
        return () => clearTimeout(timer);
    }, [done, isTouched]);
    const toggle = (i: number) => {
        setIsTouched(true);
        setDone(current => current.includes(i) ? current.filter(item => item !== i) : [...current, i]);
    };
    return <div className="st-demo" role="group" aria-label="try it: a day in todolnik">
        <DayProgress day="demo" done={done.length} total={TASKS.length} value={done.length / TASKS.length} title="demo progress" details={`${done.length} / ${TASKS.length} tasks`} />
        <div className="fd-tone tone-amber">
            <div className="fd-head st-demo-head">
                <span className="fd-badge fd-shape fd-num user-text shape-cookie" aria-hidden="true">H</span>
                <span className="fd-open"><span className="fd-name">home</span><span className="fd-sub">{done.length === TASKS.length ? 'all done' : `${TASKS.length - done.length} to go`}</span></span>
            </div>
            {TASKS.map(({ title, icon: Icon, note, urgency }, i) => {
                const isDone = done.includes(i);
                return <div key={title} className="fd-slot"><div className={`fd-task ${isDone ? 'is-done' : ''} ${i === TASKS.length - 1 ? 'is-last' : ''}`}>
                    <div className="fd-row" onClick={() => toggle(i)}>
                        <TaskCheck checked={isDone} urgency={urgency} label={title} onToggle={() => toggle(i)} />
                        <span className="fd-text"><span className="fd-strike">{title}</span></span>
                        {note && <span className="fd-marks"><span>{Icon && <Icon size={16} aria-hidden="true" />}{note}</span></span>}
                    </div>
                </div></div>;
            })}
        </div>
    </div>;
}
