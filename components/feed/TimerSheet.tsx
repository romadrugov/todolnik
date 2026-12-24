import React, { useEffect, useId, useRef, useState } from 'react';
import { Check, Pause, Play, RotateCcw } from 'lucide-react';
import type { Habit } from '../../types';
import NumberField from './NumberField';
import Sheet from './Sheet';
import { goalStep, habitNote, withProgress } from './habitDay';
import { showParty } from './snackbar';

const RADIUS = 104, WAVES = 24;
/** A wavy circle around the zero point. */
const WAVY = `M${Array.from({ length: 361 }, (_, i) => {
    const turn = i / 360 * 2 * Math.PI, radius = RADIUS + 3.5 * Math.sin(turn * WAVES);
    return `${(radius * Math.cos(turn)).toFixed(1)} ${(radius * Math.sin(turn)).toFixed(1)}`;
}).join('L')}Z`;

/** Wavy ring; the waves run while the timer does. */
function Ring({ fraction, isRunning }: { fraction: number; isRunning: boolean }) {
    const mask = useId();
    return <svg className={`fd-ring ${isRunning ? 'is-running' : ''}`} viewBox="-116 -116 232 232" aria-hidden="true">
        <mask id={mask} maskUnits="userSpaceOnUse" x="-116" y="-116" width="232" height="232">
            <circle r={RADIUS} pathLength={1} strokeDasharray={`${fraction} 2`} fill="none" stroke="#fff" strokeWidth={22} transform="rotate(-90)" />
        </mask>
        <circle className="is-track" r={RADIUS} />
        {fraction > 0 && <g mask={`url(#${mask})`}>
            <circle className="is-under" r={RADIUS} />
            <path d={WAVY} />
        </g>}
        {/* Round ends over the cut waves. */}
        {fraction > 0 && fraction < 1 && [0, fraction].map((turn, i) => <circle key={i} className="is-end" r={6} cy={-RADIUS} transform={`rotate(${turn * 360})`} />)}
    </svg>;
}

const clockText = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

/**
 * Timer of a goal in minutes: down to zero for a habit to do, up for one to avoid.
 * Measured time is never lost: closing the sheet keeps it as well.
 */
export default function TimerSheet({ habit, date, tone, onSave, onClose }: {
    habit: Habit; date: string; tone: string;
    /** `isKept`: the sheet was closed without the save button. */
    onSave: (minutes: number, isKept: boolean) => void; onClose: () => void;
}) {
    const saved = habit.currentProgress?.[date] ?? 0;
    const target = habit.goalTarget ?? 1;
    const isDo = habit.type === 'do';
    const limit = isDo ? target * 60 : Infinity;
    /** Seconds of the day before the last start. By the system time, so a locked phone does not stop it. */
    const [clock, setClock] = useState<{ banked: number; startedAt: number | null }>({ banked: saved * 60, startedAt: null });
    const [now, setNow] = useState(Date.now);
    const [hasRun, setHasRun] = useState(false);
    const isSaved = useRef(false);

    const secondsAt = (time: number) => Math.min(limit, clock.banked + (clock.startedAt === null ? 0 : Math.max(0, Math.floor((time - clock.startedAt) / 1000))));
    const seconds = secondsAt(now);
    const isRunning = clock.startedAt !== null;
    const isDone = isDo && seconds >= limit;
    const minutesOf = (total: number) => !isDo ? Math.floor(total / 60) : total >= limit ? target : Math.min(target - 1, Math.round(total / 60));
    const minutes = minutesOf(seconds);

    useEffect(() => {
        if (!isRunning) return;
        const tick = () => setNow(Date.now());
        const timer = setInterval(tick, 250);
        document.addEventListener('visibilitychange', tick);
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
    }, [isRunning]);
    const wasDone = useRef(isDone);
    useEffect(() => {
        if (isDone && !wasDone.current) showParty(tone);
        wasDone.current = isDone;
        if (isDone && isRunning) setClock({ banked: limit, startedAt: null });
    }, [isDone, isRunning, limit, tone]);

    const toggle = () => {
        const time = Date.now();
        setNow(time);
        setHasRun(true);
        setClock({ banked: secondsAt(time), startedAt: isRunning ? null : time });
    };
    const setMinutes = (next: number) => {
        const time = Date.now();
        setNow(time);
        // A step moves the clock and keeps its seconds, a typed number replaces it.
        const isStep = Math.abs(next - minutes) === step && next !== 0;
        setClock({ banked: isStep ? Math.max(0, secondsAt(time) + (next - minutes) * 60) : next * 60, startedAt: isRunning ? time : null });
    };
    const reset = () => { setClock({ banked: saved * 60, startedAt: null }); setHasRun(false); };
    const step = goalStep(habit);

    const leave = () => {
        const measured = minutesOf(secondsAt(Date.now()));
        onClose();
        if (!isSaved.current && hasRun && measured !== saved) onSave(measured, true);
    };
    return <Sheet label={habit.title} className={tone} onClose={leave}
        footer={close => <button type="button" className="fd-main" disabled={minutes === saved} onClick={() => {
            isSaved.current = true;
            close(() => onSave(minutes, false));
        }}>{minutes === saved ? 'nothing to save yet' : `save ${minutes} min`}</button>}>{() => <>
        <div>
            <h2 className="user-text">{habit.title}</h2>
            <p className="fd-note">{habitNote(withProgress(habit, date, minutes), date)}</p>
        </div>
        <div className="fd-timer">
            <Ring fraction={Math.min(1, seconds / (target * 60))} isRunning={isRunning} />
            {isDone ? <span className="fd-shape shape-burst"><Check size={64} strokeWidth={2.5} aria-label="done" /></span>
                : <div role="timer" aria-label={isDo ? 'time left' : 'time spent'}>
                    <b className="fd-num">{clockText(isDo ? limit - seconds : seconds)}</b>
                    <span className="fd-note">{isDo ? 'left' : `of ${target} min`}</span>
                </div>}
        </div>
        <div className="fd-timer-actions">
            <button type="button" className="fd-round" aria-label="reset" disabled={!isRunning && seconds === saved * 60} onClick={reset}><RotateCcw size={24} aria-hidden="true" /></button>
            <button type="button" className={`fd-play ${isRunning ? 'is-on' : ''}`} disabled={isDone} onClick={toggle}>
                {isDone ? 'goal reached' : isRunning ? <><Pause size={28} fill="currentColor" aria-hidden="true" />pause</>
                    : <><Play size={28} fill="currentColor" aria-hidden="true" />{hasRun ? 'go on' : 'start'}</>}
            </button>
        </div>
        <h3>minutes on this day</h3>
        <NumberField label="minutes on this day" value={minutes} max={isDo ? target : undefined} step={step} onChange={setMinutes} />
    </>}</Sheet>;
}
