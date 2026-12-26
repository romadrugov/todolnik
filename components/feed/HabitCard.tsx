import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus, RotateCcw } from 'lucide-react';
import type { Habit } from '../../types';
import type { HabitCompletionAction } from '../../utils/habitProgress';
import type { HabitDisplay } from '../../utils/unifiedHome';
import { getToday } from '../../utils/dateUtils';
import { getChallenge, getChallengeOn } from '../../utils/habitChallenge';
import { restartChallenge } from '../../utils/habitSchedule';
import { feedTone } from '../../utils/listColors';
import { logger } from '../../utils/logger';
import ChallengeSheet, { MAX_CHALLENGE } from './ChallengeSheet';
import HabitSheet from './HabitSheet';
import { ChallengePath, FlameCount, HabitDrop, HabitMonth, HabitWeeks, SlipButton, StreakFlame } from './HabitParts';
import { HabitWalk } from './HabitWalk';
import QuantitySheet from './QuantitySheet';
import TimerSheet from './TimerSheet';
import { formatAmount, habitDay, habitNote, habitStreak } from './habitDay';
import { showParty, showSnack } from './snackbar';
import { Chevron, Fold, Wave } from './ui';

export type HabitHandlers = {
    onToggle?: (habitId: string, date: string, action?: HabitCompletionAction) => void;
    onProgress?: (habitId: string, date: string, progress: number) => void;
    onUpdate?: (habit: Habit) => Promise<void>;
    onEdit?: (habit: Habit) => void;
    onDelete?: (habitId: string) => void;
};
/** Bigger goals are typed in: nobody taps 8000 steps. */
const MAX_TAPS = 20;

export default function HabitCard({ habit, display, date, isExpanded: isOpenCard = true, startsOpen = false, onToggleExpanded, onDisplay, onToggle, onProgress, onUpdate, onEdit, onDelete }: HabitHandlers & {
    habit: Habit; display: HabitDisplay; date: string; isExpanded?: boolean; onToggleExpanded?: () => void;
    /** Its sheet is open from the start. */
    startsOpen?: boolean;
    /** Present where every habit has its own look. */
    onDisplay?: (display: HabitDisplay) => void;
}) {
    const today = getToday();
    const [isOpen, setIsOpen] = useState(startsOpen);
    /** A day whose goal is being edited, and whether to come back to the sheet. */
    const [editing, setEditing] = useState<{ date: string; back: boolean } | null>(null);
    const [challengeEdit, setChallengeEdit] = useState<{ kind: 'extend' | 'repeat'; back: boolean } | null>(null);
    const [month, setMonth] = useState((date < today ? date : today).slice(0, 7));
    useEffect(() => setMonth((date < today ? date : today).slice(0, 7)), [date, today]);
    const lastTap = useRef(0);
    const latestValue = useRef({ date: '', value: 0, at: 0 });

    const challenge = getChallenge(habit, today);
    /** The challenge on the day of this page, which may be tomorrow. */
    const shown = getChallengeOn(habit, date, today);
    const tone = feedTone(habit.color);
    const day = habitDay(habit, date, today);
    const streak = habitStreak(habit, date, today);
    const view = display.view === 'Challenge' && !challenge ? 'Today' : display.view;
    // "Today" is one line anyway, and the way of a challenge is the whole point of its card: they do not fold.
    const canFold = view !== 'Today' && view !== 'Challenge';
    const isExpanded = isOpenCard || !canFold;

    const isWon = !!challenge?.isCompleted;
    const wasWon = useRef({ target: challenge?.total, isWon });
    useEffect(() => {
        if (habit.type === 'do' && isWon && !wasWon.current.isWon && wasWon.current.target === challenge?.total) showParty(tone);
        wasWon.current = { target: challenge?.total, isWon };
    }, [isWon, challenge?.total, habit.type, tone]);

    const setProgress = (on: string, value: number) => {
        latestValue.current = { date: on, value, at: Date.now() };
        onProgress?.(habit.id, on, value);
    };
    /** Quick taps go one after another, even when the previous one has not come back from the store yet. */
    const addProgress = (on: string, by: number, max = Infinity) => {
        const latest = latestValue.current;
        const current = latest.date === on && Date.now() - latest.at < 1000 ? latest.value : habitDay(habit, on, today).value;
        setProgress(on, Math.min(max, Math.max(0, current + by)));
    };
    const toggle = (on: string) => {
        const state = habitDay(habit, on, today);
        if (state.isCounted) {
            lastTap.current = Date.now();
            onToggle?.(habit.id, on, state.isDone ? -1 : 'increment');
            if (state.isDone && canOpen) showSnack('day cleared', async store => {
                for (let i = 0; i < state.value; i++) await store.toggleHabitCompletion(habit.id, on, 'extra');
            });
            return;
        }
        // A second tap right after the first is an accident, not a change of mind.
        if (Date.now() - lastTap.current < 350) return;
        lastTap.current = Date.now();
        onToggle?.(habit.id, on);
        if (canOpen && habit.type === 'avoid' && !state.isSlip) showSnack('slip recorded', store =>
            store.habits.find(item => item.id === habit.id)?.completedOn.includes(on) ? store.toggleHabitCompletion(habit.id, on) : undefined);
    };
    const canOpen = !!(onEdit || onDelete || onDisplay);
    const canMark = day.isGoal ? !!onProgress : !!onToggle;
    const tap = () => {
        // One tap too many must not clear a full day: the sheet has a minus for that.
        if (day.isCounted && !day.isGoal && day.isDone && canOpen) { if (Date.now() - lastTap.current > 600) setIsOpen(true); }
        else if (!day.isGoal) toggle(date);
        else if (day.isDone && habit.type === 'do' && canOpen) setIsOpen(true);
        else if (habit.goalType === 'quantity' && day.target <= MAX_TAPS && !day.isDone) addProgress(date, 1, habit.type === 'do' ? day.target : undefined);
        else setEditing({ date, back: false });
    };
    const tapDay = (back: boolean) => (on: string) => {
        if (habitDay(habit, on, today).isCounted && Date.now() - lastTap.current < 600 && habitDay(habit, on, today).isDone) return;
        if (!habitDay(habit, on, today).isGoal) { toggle(on); return; }
        setIsOpen(false);
        setEditing({ date: on, back });
    };
    const update = (changes: Partial<Habit>) => {
        onUpdate?.({ ...habit, ...changes }).catch(error => {
            logger.error('Failed to update habit', error, 'HabitCard');
            showSnack('could not save the habit');
        });
    };
    /** One sheet at a time: this one comes instead of the sheet of the habit. */
    const editChallenge = (kind: 'extend' | 'repeat') => {
        setIsOpen(false);
        setChallengeEdit({ kind, back: isOpen });
    };

    const name = canOpen
        ? <button type="button" className="fd-cover user-text" data-home-drag-surface="true" aria-haspopup="dialog" onClick={() => setIsOpen(true)}><span>{habit.title}</span></button>
        : <span className="block text-lg font-medium user-text">{habit.title}</span>;
    const drop = (size?: 'is-mini') => <HabitDrop habit={habit} date={date} size={size} onTap={canMark ? tap : undefined} />;
    const underway = shown && !shown.isCompleted ? shown : null;
    const flame = <StreakFlame streak={streak} challenge={underway} />;
    const firstDay = !underway && streak === 0 && today === habit.startDate ? 'first day' : '';
    const note = (...parts: string[]) => {
        const text = parts.filter(Boolean).join(' · ');
        return text ? <p className="fd-note user-text">{text}</p> : null;
    };
    const status = habitNote(habit, date, today);
    const chevron = onToggleExpanded && canFold && <button type="button" className="fd-icon" aria-expanded={isExpanded}
        aria-label={isExpanded ? 'collapse habit details' : 'expand habit details'} onClick={onToggleExpanded}><Chevron open={isExpanded} /></button>;
    const won = challenge?.isCompleted && <div className="fd-won">
        <p>{challenge.total}-day challenge completed!</p>
        <p className="fd-note">{challenge.total} successful, {challenge.missed} missed</p>
        {onUpdate && <div className="flex gap-2 mt-2">
            {challenge.total < MAX_CHALLENGE && <button type="button" className="fd-pill" onClick={() => editChallenge('extend')}><Plus size={18} aria-hidden="true" />extend</button>}
            <button type="button" className="fd-pill" onClick={() => editChallenge('repeat')}><RotateCcw size={18} aria-hidden="true" />repeat</button>
        </div>}
    </div>;
    const isAvoidToggle = habit.type === 'avoid' && !day.isGoal;
    // A slip is not a success to tick off, so it has a button of its own. It keeps calm: no red.
    const slip = <SlipButton habit={habit} isSlip={day.isSlip} disabled={!day.canEdit || !canMark} onTap={tap} />;
    const pill = <button type="button" className={`fd-pill ${day.isDone ? 'is-on' : ''} ${day.isSlip ? 'is-slip' : ''}`} disabled={!day.canEdit || !canMark} onClick={tap}>
        {day.isDone ? <><Check size={18} aria-hidden="true" />done</> : day.isCounted ? `${formatAmount(day.value)} of ${formatAmount(day.target)}` : 'mark done'}
    </button>;

    let card: React.ReactNode;
    if (view === 'Tile' || view === 'Streak') {
        card = <div className={`fd-tile ${view === 'Tile' && isAvoidToggle && day.isScheduled ? 'has-slip' : ''}`}>
            <h3 className="w-full">{name}</h3>
            <div className="fd-tile-mid">
                {view === 'Tile' ? <HabitDrop habit={habit} date={date} challenge={underway} onTap={canMark ? tap : undefined} /> : <div className={`fd-streak fd-num ${day.isSlip ? 'is-slip' : ''}`}>
                    <i className="shape-sunny" aria-hidden="true" /><FlameCount streak={streak} challenge={underway} hasFlame={false} />
                </div>}
                {view === 'Tile' && !(isAvoidToggle && day.isScheduled) && flame}
            </div>
            {view === 'Tile' && isAvoidToggle && day.isScheduled && slip}
        </div>;
    } else {
        const isToday = view === 'Today';
        /** Its day is marked on the way itself. */
        const isWay = view === 'Challenge' && underway !== null;
        const isWalk = isToday && day.isAutomatic && day.isGoal;
        // The walk shows its own numbers and has the challenge in the corner.
        const isUnderway = day.isScheduled && !day.isDone && habit.currentProgress?.[date] != null;
        const details = isWalk ? note(isUnderway ? '' : status) : isToday ? note(status) : view === 'Challenge' ? (!isWay || day.isCounted) && note(status) : note(firstDay);
        // Something is always left to mark the day with, collapsed or not.
        const action = isWalk ? underway && flame : isWay ? flame : isAvoidToggle && day.isScheduled ? slip : isExpanded && view === 'Weekly' ? null : isToday ? drop() : isExpanded ? pill : drop('is-mini');
        const wave = isToday && !isWalk && habit.type === 'do' && (shown && !day.isCounted ? !shown.isCompleted && shown.completed / shown.total : day.isCounted && day.fraction);
        card = <div className="fd-habit">
            <div className="fd-line">
                <div className="is-grow">
                    <div className="fd-habit-name">
                        <h3>{name}</h3>
                        {!isWalk && !isWay && (!isToday || isAvoidToggle || underway) && flame}
                    </div>
                    {isExpanded && details}
                    {isToday && habit.details && <p className="fd-note user-text line-clamp-2">{habit.details}</p>}
                </div>
                {action}
                {chevron}
            </div>
            {isWalk && <HabitWalk habit={habit} date={date} />}
            {typeof wave === 'number' && <Wave value={wave} label={day.isCounted ? `${habit.title}: ${formatAmount(day.value)} of ${formatAmount(day.target)}` : `${habit.title}: ${shown?.completed} of ${shown?.total} days`} />}
            {!canFold ? won || (isWay && <div className="fd-body"><ChallengePath {...underway} habit={habit} date={date} onTap={canMark ? tap : undefined} /></div>)
                : <Fold open={isExpanded}>{isExpanded && <div className="fd-body">
                    {view === 'Weekly' ? <HabitWeeks habit={habit} count={display.weeks} date={date} onDay={canMark ? tapDay(false) : undefined} />
                        : <HabitMonth habit={habit} month={month} onMonth={setMonth} />}
                </div>}</Fold>}
        </div>;
    }

    /** Time kept by a closed timer was not asked for, so it can be taken back. */
    const saveTime = (on: string, minutes: number, isKept: boolean) => {
        const before = habitDay(habit, on, today).value;
        setProgress(on, minutes);
        if (isKept && canOpen) showSnack(`${minutes} min saved`, store => store.updateGoalProgress(habit.id, on, before));
    };
    const goalProps = editing && { habit, date: editing.date, tone, onClose: () => { setIsOpen(editing.back); setEditing(null); } };
    return <>
        <div className={tone} data-habit-view={view} data-habit-completed={day.isDone || undefined}>{card}</div>
        {isOpen && <HabitSheet habit={habit} date={date} tone={tone} display={{ ...display, view }} challenge={shown} won={won}
            onClose={() => setIsOpen(false)} onDisplay={onDisplay}
            onTap={!canMark ? undefined : () => (day.isGoal ? setEditing({ date, back: true }) : day.isCounted && day.isDone ? undefined : toggle(date))}
            onStep={!canMark ? undefined : by => {
                if (day.isGoal) addProgress(date, by);
                // Index 0 takes one repetition away.
                else onToggle?.(habit.id, date, by > 0 ? 'extra' : 0);
            }}
            onDay={canMark ? tapDay(true) : undefined}
            onEdit={onEdit && (() => onEdit(habit))} onDelete={onDelete && (() => onDelete(habit.id))} />}
        {goalProps && (habit.goalType === 'time' ? <TimerSheet {...goalProps} onSave={(minutes, isKept) => saveTime(goalProps.date, minutes, isKept)} />
            : <QuantitySheet {...goalProps} onSave={value => setProgress(goalProps.date, value)} />)}
        {/* A repeat keeps the history, only the start of the challenge moves. */}
        {challengeEdit && <ChallengeSheet kind={challengeEdit.kind} title={habit.title} days={challenge?.total ?? 30} tone={tone}
            onClose={() => { setIsOpen(challengeEdit.back); setChallengeEdit(null); }}
            onConfirm={days => update(challengeEdit.kind === 'extend' ? { challengeDays: days } : { schedule: restartChallenge(habit, today), challengeDays: days })} />}
    </>;
}
