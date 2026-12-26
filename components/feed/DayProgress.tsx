import React, { useEffect, useRef } from 'react';
import { ChevronRight } from 'lucide-react';
import DotEater from './DotEater';
import { showParty } from './snackbar';

/** How much of the day is done. `value` also counts parts of unfinished habits. */
export default function DayProgress({ day, done, total, value, title, details, onOpen }: { day: string; done: number; total: number; value: number; title: string; details: string; /** Opens the statistics. */ onOpen?: () => void }) {
    const complete = total > 0 && done === total;
    const previous = useRef({ day, complete });
    useEffect(() => {
        // Only when the last item is finished on this very screen, not when a finished day opens.
        if (complete && !previous.current.complete && previous.current.day === day) showParty();
        previous.current = { day, complete };
    }, [day, complete]);
    return <section className={`dashboard-progress fd-progress ${onOpen ? 'is-link' : ''}`} aria-label={title}>
        <span className="fd-num fd-progress-count" title={details}>{done}</span>
        <div>
            <p><span><b className="font-medium">{complete ? 'all done!' : `of ${total} done`}</b>{!complete && `, ${total - done} to go`}</span>{onOpen && <ChevronRight size={20} aria-hidden="true" />}</p>
            {/* An unfinished day never looks complete. */}
            <DotEater key={day} done={done} total={total} value={complete ? 1 : Math.min(value, 0.99)} label={`${title}: ${details}`} />
        </div>
        {onOpen && <button type="button" className="fd-progress-open" aria-label="my progress" onClick={onOpen} />}
    </section>;
}
