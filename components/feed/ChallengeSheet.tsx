import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ChallengePath } from './HabitParts';
import Sheet from './Sheet';
import { daysWord } from './habitDay';

export const MAX_CHALLENGE = 365;
const MORE = [7, 14, 21, 30];
const LENGTHS = [7, 14, 21, 30, 60, 90, 100, 180, 365];
/** The current length comes first: people mostly go for the same again. */
const withFirst = (first: number, days: number[]) => [first, ...days.filter(item => item !== first)];

/** After a finished challenge: more days on top of it, or a new one from today. */
export default function ChallengeSheet({ kind, title, days, tone, onConfirm, onClose }: {
    kind: 'extend' | 'repeat'; title: string; days: number; tone: string;
    /** Gets the length of the whole challenge. */
    onConfirm: (days: number) => void; onClose: () => void;
}) {
    const isExtend = kind === 'extend';
    const options = isExtend ? withFirst(days, MORE).filter(more => days + more <= MAX_CHALLENGE) : withFirst(days, LENGTHS);
    // Close to the longest challenge only the rest of it fits.
    if (!options.length) options.push(MAX_CHALLENGE - days);
    const [picked, setPicked] = useState(options[0]);
    const total = isExtend ? days + picked : picked;
    return <Sheet label={`${kind} challenge`} className={tone} onClose={onClose}
        footer={close => <button type="button" className="fd-main" onClick={() => close(() => onConfirm(total))}>
            {isExtend ? `extend to ${total} days` : `start ${total} ${daysWord(total)}`}
        </button>}>{() => <>
        <div>
            <h2>{isExtend ? 'extend the challenge' : 'start it again'}</h2>
            <p className="fd-note user-text break-words">{title}{!isExtend && ' · from today, your history stays'}</p>
        </div>
        <div className="fd-block">
            <p className="fd-days fd-num" aria-live="polite">{isExtend && <><span>{days}</span><ArrowRight size={28} aria-label="to" /></>}<b>{total}</b><small>{daysWord(total)}</small></p>
            <ChallengePath completed={isExtend ? days : 0} total={total} />
        </div>
        <div className="fd-chips" role="group" aria-label={isExtend ? 'more days' : 'length'}>
            {options.map(option => <button key={option} type="button" className={`fd-pill ${option === picked ? 'is-on' : ''}`} aria-pressed={option === picked}
                onClick={() => setPicked(option)}>{isExtend && '+'}{option} {daysWord(option)}</button>)}
        </div>
    </>}</Sheet>;
}
