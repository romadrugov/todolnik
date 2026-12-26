import React from 'react';
import { Flag } from 'lucide-react';
import { getDayAfterTomorrow, getToday, getTomorrow } from '../../utils/dateUtils';
import { MonthGrid } from '../editor/fields';
import { dateText, shortDate } from '../editor/format';
import Sheet from './Sheet';

const weekday = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();

/** A day from the calendar. A tap on a day is the choice: there is nothing to confirm. */
export default function DateSheet({ title, note, tone = 'fd-tone tone-primary', value, min, deadline, hasShortcuts = false, onPick, onClose }: {
    title: string; note?: string; tone?: string; value: string; min?: string; deadline?: string | null;
    /** The three nearest days above the calendar. */
    hasShortcuts?: boolean; onPick: (date: string) => void; onClose: () => void;
}) {
    const dayAfter = getDayAfterTomorrow();
    const near = [{ date: getToday(), name: 'today' }, { date: getTomorrow(), name: 'tomorrow' }, { date: dayAfter, name: weekday(dayAfter) }];
    return <Sheet label={title} className={tone} onClose={onClose}>{close => <>
        <div>
            <h2>{title}</h2>
            {note && <p className="fd-note user-text break-words">{note}</p>}
            {deadline && <p className="fd-note flex items-center gap-1"><Flag size={14} aria-hidden="true" />deadline: {dateText(deadline)}</p>}
        </div>
        {hasShortcuts && <div className="fd-views" role="group" aria-label="nearest days">
            {near.map(({ date, name }) => <button key={date} type="button" aria-pressed={date === value} onClick={() => close(() => onPick(date))}>
                {name}<small>{deadline && date > deadline ? 'after deadline' : shortDate(date)}</small>
            </button>)}
        </div>}
        <div className="fd-block"><MonthGrid value={value} min={min} deadline={deadline} onChange={date => close(() => onPick(date))} /></div>
    </>}</Sheet>;
}
