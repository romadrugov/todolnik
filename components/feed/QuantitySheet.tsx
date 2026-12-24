import React, { useState } from 'react';
import type { Habit } from '../../types';
import { HabitDrop } from './HabitParts';
import NumberField from './NumberField';
import Sheet from './Sheet';
import { formatAmount, goalStep, habitNote, withProgress } from './habitDay';

/** How much of a goal is done on one day. */
export default function QuantitySheet({ habit, date, tone, onSave, onClose }: {
    habit: Habit; date: string; tone: string; onSave: (value: number) => void; onClose: () => void;
}) {
    const [value, setValue] = useState(habit.currentProgress?.[date] ?? 0);
    const target = habit.goalTarget ?? 1;
    const isDo = habit.type === 'do';
    // The drop fills up while the number is being typed.
    const preview = withProgress(habit, date, value);
    return <Sheet label={habit.title} className={tone} onClose={onClose}
        footer={close => <button type="button" className="fd-main" onClick={() => close(() => onSave(value))}>save</button>}>{close => <>
        <div>
            <h2 className="user-text">{habit.title}</h2>
            <p className="fd-note user-text">{habitNote(preview, date)}</p>
        </div>
        <div className="fd-stepper"><HabitDrop habit={preview} date={date} size="is-big" /></div>
        <NumberField label={`${habit.goalUnit || 'amount'} on this day`} value={value} max={isDo ? target : undefined} step={goalStep(habit)} hasFocus
            onChange={setValue} onEnter={() => close(() => onSave(value))} />
        {isDo && value < target && <div className="flex justify-center">
            <button type="button" className="fd-pill" onClick={() => setValue(target)}>all {formatAmount(target)}</button>
        </div>}
    </>}</Sheet>;
}
