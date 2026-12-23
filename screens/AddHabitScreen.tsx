import React, { useRef, useState } from 'react';
import { CalendarDays, Check, HeartPulse, Repeat, Trophy, Undo2 } from 'lucide-react';
import { isEqual } from 'lodash-es';
import type { Habit, HealthHabitMetric } from '../types';
import EditorFrame, { savedPause, useEditorClose, type SaveState } from '../components/editor/EditorFrame';
import { Chips, DateField, Group, NameFields, RepeatField, Row, Segments, Slider, Stepper, SwitchRow } from '../components/editor/fields';
import { dateText, daysText, minutesText, repeatText } from '../components/editor/format';
import {
    habitBadge, habitFormOf, habitOfForm, habitSummary, isAutomaticMetric, MAX_CHALLENGE_DAYS, MAX_DAILY_COUNT, MAX_MINUTES, MAX_QUANTITY,
    metricsFor, withAllowedMetric, withMetric, type HabitForm,
} from '../components/editor/habitForm';
import { Chevron, Fold } from '../components/feed/ui';
import { useStore } from '../context/AppContext';
import { getToday } from '../utils/dateUtils';
import { healthConnect, metricAllowed } from '../utils/healthConnect';
import { feedTone, listColorOptions } from '../utils/listColors';
import { logger } from '../utils/logger';

interface AddHabitScreenProps {
    onDone: () => void;
    habitToEdit?: Partial<Habit> | null;
    /** Desktop: shown as a window over the current screen. */
    windowed?: boolean;
    /** What was already filled in before the switch between task and habit. */
    draft?: Partial<HabitForm>;
    onSwitchKind?: (form: HabitForm) => void;
}

const HINTS = {
    do: { check: 'mark it done, once or several times a day', quantity: 'reach a number during the day', time: 'spend this much time during the day' },
    avoid: { check: 'every day counts until you mark a slip', quantity: 'stay within a number, going over is a slip', time: 'stay within this much time, going over is a slip' },
};
const METRIC_NAMES: Record<HealthHabitMetric | '', string> = { '': 'off', water: 'hydration', steps: 'steps', distance: 'distance' };
const toChips = <T extends string | number>(values: T[], label: (value: T) => string = String) => values.map(value => ({ value, label: label(value) }));

const AddHabitScreen: React.FC<AddHabitScreenProps> = ({ onDone, habitToEdit, windowed = false, draft, onSwitchKind }) => {
    const { addHabit, updateHabit, deleteHabit, habits } = useStore();
    // The habit as it was opened: later syncs must not touch what is being typed.
    const [habit] = useState(habitToEdit);
    const isNew = !habit?.id;
    const [initial] = useState(() => habitFormOf(habit));
    const [form, setForm] = useState<HabitForm>(() => ({ ...initial, ...draft }));
    const set = (change: Partial<HabitForm>) => setForm(current => withAllowedMetric({ ...current, ...change }));

    const [open, setOpen] = useState<'color' | 'health' | 'repeat' | 'start' | null>(null);
    const toggle = (row: typeof open) => setOpen(open === row ? null : row);
    const [isMissing, setIsMissing] = useState(false);
    const [error, setError] = useState('');
    const [progress, setProgress] = useState<'saving' | 'saved' | null>(null);
    const nameRef = useRef<HTMLTextAreaElement>(null);

    const isDirty = !isEqual(form, initial);
    const close = useEditorClose(isDirty, onDone);
    const hasTitle = !!form.title.trim();
    const isDo = form.type === 'do';
    const metrics = metricsFor(form);
    const isAutomatic = isAutomaticMetric(form.metric);
    const badge = habitBadge(form);
    const tone = feedTone(form.color);

    const save = async () => {
        if (!hasTitle) {
            // The class has to go away first for the card to shake again.
            setIsMissing(false);
            requestAnimationFrame(() => setIsMissing(true));
            nameRef.current?.focus();
            nameRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
            return;
        }
        const volume = Number(form.volumeMl);
        if (form.metric === 'water' && !(volume >= 1 && volume <= 5000)) {
            setOpen('health');
            setError('one mark can be from 1 to 5000 ml.');
            return;
        }
        setError('');
        setProgress('saving');
        try {
            if (form.metric) {
                const status = await healthConnect.getStatus();
                if (status.availability === 'available' && !metricAllowed(status, form.metric)
                    && !metricAllowed(await healthConnect.requestAccess({ metric: form.metric }), form.metric)) {
                    setError('health connect did not give access. allow it or turn the link off.');
                    setProgress(null);
                    return;
                }
            }
            const data = habitOfForm(form, habit);
            if (isNew) await addHabit(data);
            else {
                // Marks made while the form was open stay.
                const current = habits.find(item => item.id === habit.id);
                await updateHabit({ ...habit, ...current, ...data, id: habit.id, completedOn: current?.completedOn || habit.completedOn || [], position: habit.position ?? 0 } as Habit);
            }
            setProgress('saved');
            await savedPause();
            close.leave();
        } catch (reason) {
            logger.error('Failed to save habit', reason, 'AddHabitScreen');
            setProgress(null);
            setError('the habit was not saved. try again.');
        }
    };
    const remove = async () => {
        try {
            await deleteHabit(habit!.id!);
            close.leave();
        } catch (reason) {
            logger.error('Failed to delete habit', reason, 'AddHabitScreen');
            setError('the habit was not deleted. try again.');
        }
    };

    const state: SaveState = progress ?? (!hasTitle ? 'missing' : !isNew && !isDirty ? 'unchanged' : 'ready');
    const label = state === 'missing' ? 'name the habit first' : state === 'unchanged' ? 'no changes yet' : 'save habit';
    const closeLayer = () => { if (!open) return false; setOpen(null); return true; };

    const main = <>
        <div className={`ed-card ${isMissing ? 'is-missing' : ''}`}>
            <div className="ed-card-top">
                <div><NameFields inputRef={nameRef} placeholder="name the habit" title={form.title} details={form.details} hasFocus={isNew && !form.title} onChange={set} /></div>
                <span className={`ed-badge fd-shape fd-num ${badge ? 'shape-cookie' : isDo ? 'shape-circle' : 'shape-sunny'}`} aria-hidden="true">
                    {badge ? <span>{badge.value}<small className="user-text">{badge.unit}</small></span> : isDo ? <Check size={36} strokeWidth={2.5} /> : <span>0<small>slips</small></span>}
                </span>
            </div>
            <p className="ed-summary user-text">{habitSummary(form)}</p>
            <button type="button" className="ed-pick" aria-expanded={open === 'color'} onClick={() => toggle('color')}>
                <span className="fd-shape shape-cookie is-dot" aria-hidden="true" />color<Chevron open={open === 'color'} size={20} />
            </button>
            <Fold open={open === 'color'}><div className="ed-colors" role="group" aria-label="color">
                {listColorOptions.map(option => {
                    const optionTone = feedTone(option.color);
                    const isOn = optionTone === tone;
                    return <button key={option.color} type="button" className={optionTone} aria-label={optionTone.split('tone-').pop()} aria-pressed={isOn} onClick={() => set(option)}>
                        <span className={`fd-shape ${isOn ? 'shape-cookie' : 'shape-circle'}`}>{isOn && <Check size={18} strokeWidth={3} aria-hidden="true" />}</span>
                    </button>;
                })}
            </div></Fold>
        </div>
        <Segments className="ed-types" label="type" value={form.type} onChange={type => set({ type })} options={[
            { value: 'do', label: <><b>do</b><span>build it up day by day</span></> },
            { value: 'avoid', label: <><b>avoid</b><span>count days without a slip</span></> },
        ]} />
    </>;
    const more = <>
        <Group title="how to count">
            <div className="ed-row is-padded">
                <Segments label="how to count" value={form.counting} onChange={counting => set({ counting })} options={toChips(['check', 'quantity', 'time'])} />
                <p className="ed-hint">{HINTS[form.type][form.counting]}</p>
                {form.counting === 'check' && isDo && <>
                    <Stepper name="times a day" value={form.dailyCount} max={MAX_DAILY_COUNT} onChange={dailyCount => set({ dailyCount })}>{form.dailyCount} <small>{form.dailyCount === 1 ? 'time a day' : 'times a day'}</small></Stepper>
                    {form.dailyCount > 1 && <input className="ed-field user-text" aria-label="what you count" placeholder="glasses, cups, times (optional)" value={form.unit} onChange={event => set({ unit: event.target.value })} />}
                </>}
                {form.counting === 'quantity' && <>
                    <Stepper name="quantity" value={form.quantity} max={MAX_QUANTITY} step={form.metric === 'steps' ? 500 : 1} onChange={quantity => set({ quantity })} />
                    {!isAutomatic && <>
                        <input className="ed-field user-text" aria-label="unit" placeholder="what do you count?" value={form.quantityUnit} onChange={event => set({ quantityUnit: event.target.value })} />
                        <Chips label="common units" value={form.quantityUnit} options={toChips(['pages', 'glasses', 'km', 'words'])} onChange={quantityUnit => set({ quantityUnit })} />
                    </>}
                </>}
                {form.counting === 'time' && <>
                    <Stepper name="time" value={form.minutes} max={MAX_MINUTES} step={form.minutes < 5 ? 1 : 5} onChange={minutes => set({ minutes })}>{minutesText(form.minutes)}</Stepper>
                    <Slider label="minutes" value={form.minutes} max={MAX_MINUTES} onChange={minutes => set({ minutes })} />
                    <Chips label="common times" value={form.minutes} options={toChips([10, 15, 30, 45, 60, 90, 120], minutesText)} onChange={minutes => set({ minutes })} />
                </>}
            </div>
            {metrics.length > 0 && <Row icon={HeartPulse} name="health connect" value={METRIC_NAMES[form.metric]} isSet={!!form.metric} isOpen={open === 'health'} onToggle={() => toggle('health')}>
                <p className="ed-hint">{form.metric === 'water' ? 'each mark is written to health connect as water' : form.metric ? 'the phone counts, the habit fills itself in' : 'link the habit to the health data on your phone'}</p>
                <Chips label="health connect data" value={form.metric} options={toChips<HealthHabitMetric | ''>(['', ...metrics], metric => METRIC_NAMES[metric])} onChange={metric => setForm(current => withMetric(current, metric))} />
                {form.metric === 'water' && <div className="ed-inline">
                    <label htmlFor="water-volume">one mark is</label>
                    <input id="water-volume" className="ed-field is-short" type="text" inputMode="decimal" value={form.volumeMl}
                        onChange={event => { if (/^\d{0,4}(\.\d*)?$/.test(event.target.value)) set({ volumeMl: event.target.value }); }} />
                    <span>ml</span>
                </div>}
            </Row>}
        </Group>
        <Group title="when">
            <Row icon={Repeat} name="repeat" value={repeatText(form.repeat)} isSet isOpen={open === 'repeat'} onToggle={() => toggle('repeat')}>
                <RepeatField value={form.repeat} date={form.startDate} onChange={repeat => { if (repeat) set({ repeat }); }} />
            </Row>
            <Row icon={CalendarDays} name={isNew || form.startDate >= getToday() ? 'starts' : 'started'} value={dateText(form.startDate)} isSet={form.startDate !== getToday()} isOpen={open === 'start'} onToggle={() => toggle('start')}>
                <DateField label="start" value={form.startDate} onChange={startDate => set({ startDate })} />
            </Row>
        </Group>
        <Group title="challenge">
            <SwitchRow icon={Trophy} name="challenge mode" note={form.challengeMode ? `finish ${daysText(form.challengeDays)}` : 'hold on for a set number of days'} isOn={form.challengeMode} onChange={challengeMode => set({ challengeMode })}>
                <Stepper name="challenge days" value={form.challengeDays} max={MAX_CHALLENGE_DAYS} onChange={challengeDays => set({ challengeDays })}>{form.challengeDays} <small>{form.challengeDays === 1 ? 'day' : 'days'}</small></Stepper>
                <Slider label="days" value={form.challengeDays} max={MAX_CHALLENGE_DAYS} onChange={challengeDays => set({ challengeDays })} />
                <Chips label="common lengths" value={form.challengeDays} options={toChips([7, 14, 21, 30, 60, 90, 100, 180, 365])} onChange={challengeDays => set({ challengeDays })} />
            </SwitchRow>
            {form.challengeMode && <SwitchRow icon={Undo2} name="start over after a miss" note={isDo ? 'a missed day takes the count back to zero' : 'a slip takes the count back to zero'}
                isOn={form.resetChallengeOnFailure} onChange={resetChallengeOnFailure => set({ resetChallengeOnFailure })} />}
        </Group>
    </>;
    return <EditorFrame kind="habit" isNew={isNew} tone={tone} windowed={windowed} isStill={!!draft} name={habit?.title ?? ''} close={close} closeLayer={closeLayer}
        onSwitchKind={onSwitchKind && (() => onSwitchKind(form))} onDelete={isNew ? undefined : remove}
        save={{ state, label, onClick: () => void save() }} notice={error} main={main} more={more} />;
};

export default AddHabitScreen;
