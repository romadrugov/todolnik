import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Minus, Plus, type LucideIcon } from 'lucide-react';
import type { RepeatConfig } from '../../types';
import { daysSinceWeekStart, getToday, getTomorrow, orderWeekdays, toLocalISOString } from '../../utils/dateUtils';
import { WEEKDAYS } from '../../utils/habitSchedule';
import { feedTone, listColorOptions } from '../../utils/listColors';
import { Chevron, Fold } from '../feed/ui';
import { DAY_NAMES, isSamePreset, localDate, REPEAT_PRESETS, shortDate, weekdayIndex } from './format';

/** Controls of the editors (Material 3 Expressive). Styles: editor.css. */

type Option<T> = { value: T; label: React.ReactNode };

/** Connected button group: one choice out of a few. */
export const Segments = <T extends string>({ label, value, options, onChange, className = '' }: {
    label: string; value: T | null; options: Option<T>[]; onChange: (value: T) => void; className?: string;
}) => <div className={`ed-segments ${className}`} role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>)}
</div>;

export const Chip = ({ isOn, ...props }: { isOn?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) =>
    <button type="button" className="ed-chip" aria-pressed={isOn} {...props} />;

export const Chips = <T extends string | number>({ label, value, options, onChange }: {
    label: string; value: T | null; options: Option<T>[]; onChange: (value: T) => void;
}) => <div className="ed-chips" role="group" aria-label={label}>
    {options.map(option => <Chip key={option.value} isOn={option.value === value} onClick={() => onChange(option.value)}>{option.label}</Chip>)}
</div>;

/** A titled block of rows with small gaps between them. */
export const Group = ({ title, children }: { title: string; children: React.ReactNode }) =>
    <section className="ed-group"><h2>{title}</h2>{children}</section>;

/** Shows the whole of a block that has just been unfolded. */
function useRevealed(isOpen: boolean) {
    const ref = useRef<HTMLDivElement>(null);
    const wasOpen = useRef(isOpen);
    useEffect(() => {
        if (wasOpen.current === isOpen) return;
        wasOpen.current = isOpen;
        if (!isOpen) return;
        const timer = setTimeout(() => ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }), 340);
        return () => clearTimeout(timer);
    }, [isOpen]);
    return ref;
}

/** A row with its value on the right. The controls unfold under it. */
export function Row({ icon: Icon, name, note, value, extra, extraText, isSet, isOpen, isDisabled, onToggle, children }: {
    icon: LucideIcon; name: string; note?: string; isDisabled?: boolean;
    /** A small line under the value, and the same in words for a screen reader. */
    extra?: React.ReactNode; extraText?: string; value: string; isSet: boolean; isOpen: boolean; onToggle: () => void; children: React.ReactNode;
}) {
    const ref = useRevealed(isOpen);
    return <div ref={ref} className={`ed-row ${isOpen ? 'is-open' : ''}`}>
        <button type="button" className="ed-line" aria-label={`${name}: ${value}${extra ? `, ${extraText}` : ''}`} aria-expanded={isOpen} disabled={isDisabled} onClick={onToggle}>
            <Icon size={22} aria-hidden="true" />
            <span className="is-grow">{name}{note && <span className="ed-hint">{note}</span>}</span>
            <span className={`ed-value ${isSet ? 'is-set' : ''}`}>{value}{extra && <small>{extra}</small>}</span>
            {!isDisabled && <Chevron open={isOpen} size={20} />}
        </button>
        <Fold open={isOpen}><div className="ed-body">{children}</div></Fold>
    </div>;
}

export function SwitchRow({ icon: Icon, name, note, isOn, isDisabled, onChange, children }: {
    icon: LucideIcon; name: string; note: string; isOn: boolean; isDisabled?: boolean; onChange: (isOn: boolean) => void;
    /** Unfolds while the switch is on. */
    children?: React.ReactNode;
}) {
    const ref = useRevealed(isOn && !!children);
    return <div ref={ref} className="ed-row">
        <button type="button" className="ed-line" role="switch" aria-label={name} aria-checked={isOn} disabled={isDisabled} onClick={() => onChange(!isOn)}>
            <Icon size={22} aria-hidden="true" />
            <span className="is-grow">{name}<span className="ed-hint">{note}</span></span>
            <span className="ed-switch" aria-hidden="true" />
        </button>
        {children && <Fold open={isOn}><div className="ed-body">{children}</div></Fold>}
    </div>;
}

/** Minus and plus around a number. With a step they go through its multiples. */
export function Stepper({ name, value, max, step = 1, onChange, children }: {
    name: string; value: number; max: number; step?: number; onChange: (value: number) => void;
    /** Shown instead of the number that can be typed in. */
    children?: React.ReactNode;
}) {
    const [isEmpty, setIsEmpty] = useState(false);
    const go = (next: number) => { setIsEmpty(false); onChange(Math.max(1, Math.min(max, next))); };
    return <div className="ed-stepper">
        <button type="button" className="ed-round" aria-label={`decrease ${name}`} disabled={value <= 1} onClick={() => go((Math.ceil(value / step) - 1) * step)}><Minus size={24} aria-hidden="true" /></button>
        {children ? <div className="ed-number" aria-live="polite">{children}</div>
            : <input className="ed-number" type="text" inputMode="numeric" aria-label={`${name} target`} value={isEmpty ? '' : value}
                onBlur={() => setIsEmpty(false)}
                onChange={event => {
                    const raw = event.target.value;
                    if (raw === '') { setIsEmpty(true); return; }
                    const next = Number(raw);
                    if (!/^\d+$/.test(raw) || next < 1 || next > max) return;
                    setIsEmpty(false);
                    onChange(next);
                }} />}
        <button type="button" className="ed-round" aria-label={`increase ${name}`} disabled={value >= max} onClick={() => go((Math.floor(value / step) + 1) * step)}><Plus size={24} aria-hidden="true" /></button>
    </div>;
}

export const Slider = ({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (value: number) => void }) =>
    <input type="range" className="ed-slider" aria-label={label} min={1} max={max} value={value} onChange={event => onChange(Number(event.target.value))}
        style={{ '--fraction': (value - 1) / (max - 1) } as React.CSSProperties} />;

/** Colors of lists and habits. */
export const ColorField = ({ value, isDisabled, onChange }: { value: string; isDisabled?: boolean; onChange: (color: { color: string; textColor: string }) => void }) =>
    <div className="ed-colors" role="group" aria-label="color">
        {listColorOptions.map(option => {
            const tone = feedTone(option.color);
            const isOn = tone === feedTone(value);
            return <button key={option.color} type="button" className={tone} aria-label={tone.split('tone-').pop()} aria-pressed={isOn} disabled={isDisabled} onClick={() => onChange(option)}>
                <span className={`fd-shape ${isOn ? 'shape-cookie' : 'shape-circle'}`}>{isOn && <Check size={18} strokeWidth={3} aria-hidden="true" />}</span>
            </button>;
        })}
    </div>;

/** One month. The week starts on the day chosen in settings. The caption opens the months of the year. */
export const MonthGrid: React.FC<{
    /** Empty: no day is chosen yet. */
    value: string; onChange: (date: string) => void; min?: string; deadline?: string | null;
}> = ({ value, onChange, min = '', deadline }) => {
    const [month, setMonth] = useState(() => { const date = localDate(value || deadline || getToday()); return new Date(date.getFullYear(), date.getMonth(), 1); });
    const [isYear, setIsYear] = useState(false);
    const move = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by * (isYear ? 12 : 1), 1));
    const unit = isYear ? 'year' : 'month';
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const today = getToday();
    return <div>
        <div className="ed-month">
            <button type="button" className="fd-icon" aria-label={`previous ${unit}`} onClick={() => move(-1)}><ChevronLeft size={22} aria-hidden="true" /></button>
            <button type="button" className="ed-month-name" aria-expanded={isYear} onClick={() => setIsYear(!isYear)}>
                {isYear ? month.getFullYear() : month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }).toLowerCase()}<Chevron open={isYear} size={18} />
            </button>
            <button type="button" className="fd-icon" aria-label={`next ${unit}`} onClick={() => move(1)}><ChevronRight size={22} aria-hidden="true" /></button>
        </div>
        {isYear ? <div className="ed-months">
            {Array.from({ length: 12 }, (_, i) => <button key={i} type="button" aria-pressed={i === month.getMonth()}
                onClick={() => { setMonth(new Date(month.getFullYear(), i, 1)); setIsYear(false); }}>
                {new Date(2026, i, 1).toLocaleDateString('en-US', { month: 'short' }).toLowerCase()}
            </button>)}
        </div> : <div className="ed-calendar">
            {orderWeekdays(DAY_NAMES).map(name => <span key={name}>{name}</span>)}
            {Array.from({ length: count }, (_, i) => {
                const date = toLocalISOString(new Date(month.getFullYear(), month.getMonth(), i + 1));
                const isOn = date === value;
                return <button key={date} type="button" aria-label={date === deadline ? `${shortDate(date)}, deadline` : shortDate(date)} disabled={date < min} data-deadline={date === deadline || undefined} data-late={!!deadline && date > deadline || undefined} aria-pressed={isOn} aria-current={date === today ? 'date' : undefined}
                    className={`fd-shape ${isOn ? 'shape-cookie' : 'shape-circle'}`} style={i ? undefined : { gridColumnStart: daysSinceWeekStart(month) + 1 }}
                    onClick={() => onChange(date)}>{i + 1}</button>;
            })}
        </div>}
    </div>;
};

/** Today, tomorrow or a day from the calendar. */
export function DateField({ label, value, min, onChange }: { label: string; value: string; min?: string; onChange: (date: string) => void }) {
    const [isOpen, setIsOpen] = useState(false);
    const ref = useRevealed(isOpen);
    const today = getToday();
    const tomorrow = getTomorrow();
    const isOther = value !== today && value !== tomorrow;
    const pick = (date: string) => { onChange(date); setIsOpen(false); };
    return <div ref={ref}>
        <Segments label={label} value={isOpen || isOther ? 'other' : value === today ? 'today' : 'tomorrow'}
            options={[{ value: 'today', label: 'today' }, { value: 'tomorrow', label: 'tomorrow' },
                { value: 'other', label: <><CalendarDays size={18} aria-hidden="true" />{isOther ? shortDate(value) : 'other'}</> }]}
            onChange={day => day === 'other' ? setIsOpen(!isOpen) : pick(day === 'today' ? today : tomorrow)} />
        {/* A new date from outside opens its own month. */}
        <Fold open={isOpen}><div className="pt-2"><MonthGrid key={`${value} ${isOpen}`} value={value} min={min} onChange={pick} /></div></Fold>
    </div>;
}

/** Days of the week or of the month. Without `isOptional` at least one day stays chosen. */
export function RepeatField({ value, date, isOptional = false, onChange }: {
    value: RepeatConfig | null; date: string; isOptional?: boolean; onChange: (repeat: RepeatConfig | null) => void;
}) {
    const toggled = <T,>(days: T[], day: T) => days.includes(day) ? days.filter(item => item !== day) : [...days, day];
    const setDays = (repeat: RepeatConfig) => { if (repeat.days.length) onChange(repeat); else if (isOptional) onChange(null); };
    const setType = (type: 'never' | 'weekly' | 'monthly') => {
        if (type === (value?.type ?? 'never')) return;
        if (type === 'never') onChange(null);
        else if (type === 'monthly') onChange({ type, days: [localDate(date).getDate()] });
        else onChange({ type, days: isOptional ? [WEEKDAYS[weekdayIndex(date)]] : [...WEEKDAYS] });
    };
    return <>
        <Segments label="repeat type" value={value?.type ?? 'never'} onChange={setType}
            options={[...(isOptional ? [{ value: 'never' as const, label: 'never' }] : []), { value: 'weekly', label: 'weekly' }, { value: 'monthly', label: 'monthly' }]} />
        {value?.type === 'weekly' && <>
            <div className="ed-days" role="group" aria-label="days of the week">
                {orderWeekdays(WEEKDAYS).map(day => <button key={day} type="button" aria-pressed={value.days.includes(day)}
                    onClick={() => { const days = toggled(value.days, day); setDays({ type: 'weekly', days: WEEKDAYS.filter(item => days.includes(item)) }); }}>{DAY_NAMES[WEEKDAYS.indexOf(day)]}</button>)}
            </div>
            <div className="ed-chips">
                {REPEAT_PRESETS.map(({ name, days }) => <Chip key={name} isOn={isSamePreset(value, days)} onClick={() => onChange({ type: 'weekly', days: [...days] })}>{name}</Chip>)}
            </div>
        </>}
        {value?.type === 'monthly' && <div className="ed-days is-month" role="group" aria-label="days of the month">
            {Array.from({ length: 31 }, (_, i) => i + 1).map(day => <button key={day} type="button" aria-label={`day ${day}`} aria-pressed={value.days.includes(day)}
                onClick={() => setDays({ type: 'monthly', days: toggled(value.days, day).sort((a, b) => a - b) })}>{day}</button>)}
        </div>}
    </>;
}

/** Text that grows with its lines. */
const GrowingText = ({ inputRef, ...props }: { inputRef?: React.RefObject<HTMLTextAreaElement | null> } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) => {
    const own = useRef<HTMLTextAreaElement>(null);
    const ref = inputRef ?? own;
    useLayoutEffect(() => {
        // Browsers without `field-sizing` need the height set by hand.
        if (!ref.current || window.CSS?.supports?.('field-sizing', 'content')) return;
        ref.current.style.height = 'auto';
        ref.current.style.height = `${ref.current.scrollHeight}px`;
    }, [props.value, ref]);
    return <textarea ref={ref} rows={1} {...props} />;
};

/** Name and notes on the card. A new item gets the focus at once, so that the phone opens its keyboard. */
export function NameFields({ inputRef, placeholder, title, details, hasFocus, isReadOnly, onEnter, onChange }: {
    inputRef: React.RefObject<HTMLTextAreaElement | null>; placeholder: string; title: string;
    /** Without it there is no field for notes. */
    details?: string;
    hasFocus: boolean; isReadOnly?: boolean; onEnter?: () => void;
    onChange: (text: { title: string } | { details: string }) => void;
}) {
    useLayoutEffect(() => {
        if (!hasFocus) return;
        const focus = () => { if (document.activeElement !== inputRef.current) inputRef.current?.focus({ preventScroll: true }); };
        focus();
        // iOS can drop the first focus while the screen is still being built.
        const timer = setTimeout(focus, 50);
        return () => clearTimeout(timer);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return <>
        <GrowingText inputRef={inputRef} className="ed-name user-text" aria-label="name" placeholder={placeholder} value={title} enterKeyHint="done" readOnly={isReadOnly}
            onChange={event => onChange({ title: event.target.value.replace(/\s*\n\s*/g, ' ') })}
            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.blur(); onEnter?.(); } }} />
        {details !== undefined && <GrowingText className="ed-notes user-text" aria-label="notes" placeholder="add notes" value={details} onChange={event => onChange({ details: event.target.value })} />}
    </>;
}
