import React, { useEffect, useState } from 'react';

export const Eater = () => <svg className="fd-eater" viewBox="0 0 24 24" aria-hidden="true">
    <path className="is-jaw" d="M0 12A12 12 0 0 0 24 12Z" />
    <g>
        <path d="M0 12A12 12 0 0 1 24 12Z" />
        <circle cx="13" cy="5.5" r="1.8" />
    </g>
</svg>;
export const Ghost = () => <svg className="fd-ghost" viewBox="0 0 22 24" aria-hidden="true">
    <path d="M1 23V11A10 10 0 0 1 21 11V23L17.7 20L14.3 23L11 20L7.7 23L4.3 20Z" />
    <circle cx="7.5" cy="10" r="2" /><circle cx="14.5" cy="10" r="2" />
    <path className="is-mouth" d="M5.5 16L7.7 14.5L9.9 16L12.1 14.5L14.3 16L16.5 14.5" />
</svg>;
const Cherry = () => <svg viewBox="0 0 20 20" aria-hidden="true">
    <path className="is-stem" d="M5.5 12C6 7 9.5 3.5 16 2C13.5 5 13 8 14 12.5" />
    <path className="is-leaf" d="M16 2C12.5 -.5 8.5 .5 7 3.5C10.5 5 14 4.5 16 2Z" />
    <circle cx="5.5" cy="14.5" r="4.5" /><circle cx="14.5" cy="15.2" r="4.5" />
    <path className="is-shine" d="M3.4 13.6A2.4 2.4 0 0 1 5 12.3M12.4 14.3A2.4 2.4 0 0 1 14 13" />
</svg>;
/** The time the way to the last dot takes. */
const LAST_BITE = 700;

/** A dot for every item of the day, eaten one by one; the last one is a cherry. With the lane empty, the eater chases a ghost along it. */
export default function DotEater({ done, total, value, label }: { done: number; total: number; value: number; label: string }) {
    const isComplete = total > 0 && done >= total;
    const [isChasing, setIsChasing] = useState(isComplete);
    useEffect(() => {
        if (!isComplete) { setIsChasing(false); return; }
        const timer = setTimeout(() => setIsChasing(true), LAST_BITE);
        return () => clearTimeout(timer);
    }, [isComplete]);
    // Shares of the way: the eater stands on his, the dots left spread evenly from the one before him to the end.
    const way = Math.min(1, done / Math.max(1, total - 1));
    const left = total - done;
    const at = (share: number) => ({ '--at': share }) as React.CSSProperties;
    return <div className="fd-dots" style={{ '--dots': Math.max(1, total) } as React.CSSProperties} role="progressbar" aria-label={label}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, Math.min(1, value)) * 100)}>
        {isComplete && isChasing ? <div className="fd-chase"><div><Eater /><Ghost /></div></div> : <>
            {Array.from({ length: total }, (_, i) => <i key={i} className={`${i === total - 1 ? 'is-cherry' : ''} ${i < done ? 'is-eaten' : ''}`} style={at(i < done ? way : way + (1 - way) * (i - done) / Math.max(1, left - 1))}>{i === total - 1 && <Cherry />}</i>)}
            <span className={isComplete ? 'is-full' : ''} style={at(way)}><Eater /></span>
        </>}
    </div>;
}
