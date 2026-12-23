import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motionAllowed } from './motion';

/** Runs the action after the sheet has gone, so a card that disappears does not cut the animation. */
export type CloseSheet = (then?: () => void) => void;
const stop = (event: React.SyntheticEvent) => event.stopPropagation();

/** Bottom sheet on a phone, dialog on a desktop. */
export default function Sheet({ label, className = '', onClose, children }: {
    label: string; className?: string; onClose: () => void; children: (close: CloseSheet) => React.ReactNode;
}) {
    const [leaving, setLeaving] = useState(false);
    const panel = useRef<HTMLDivElement>(null);
    const drag = useRef<{ y: number; moved: number } | null>(null);
    const done = useRef(false);
    const latestClose = useRef(onClose);
    latestClose.current = onClose;

    const close = useCallback<CloseSheet>(then => {
        if (done.current) return;
        done.current = true;
        const finish = () => { latestClose.current(); then?.(); };
        if (!motionAllowed()) { finish(); return; }
        if (panel.current) panel.current.style.transform = '';
        setLeaving(true);
        setTimeout(finish, 180);
    }, []);

    useEffect(() => {
        const before = document.activeElement;
        panel.current?.focus({ preventScroll: true });
        const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
        document.addEventListener('keydown', onKey, true);
        return () => {
            document.removeEventListener('keydown', onKey, true);
            if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
        };
    }, [close]);

    const release = () => {
        const { moved } = drag.current ?? { moved: 0 };
        drag.current = null;
        if (moved > 90) close();
        else if (panel.current) panel.current.style.transform = '';
    };
    // React events pass through a portal to the card that opened the sheet, hence the stops.
    return createPortal(<div className="font-sans" onClick={stop} onMouseDown={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onDragStart={stop} onKeyDown={stop}>
        <div className={`fd-scrim ${leaving ? 'is-leaving' : ''}`} onClick={() => close()} />
        <div ref={panel} className={`fd-sheet ${leaving ? 'is-leaving' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
            onTouchStart={event => { drag.current = event.touches.length === 1 && event.currentTarget.scrollTop <= 0 ? { y: event.touches[0].clientY, moved: 0 } : null; }}
            onTouchMove={event => {
                if (!drag.current) return;
                drag.current.moved = Math.max(0, event.touches[0].clientY - drag.current.y);
                if (event.currentTarget.scrollTop > 0) drag.current.moved = 0;
                event.currentTarget.style.transform = drag.current.moved > 6 ? `translateY(${drag.current.moved}px)` : '';
            }}
            onTouchEnd={release} onTouchCancel={release}>
            <div className="fd-grab" aria-hidden="true" />
            {children(close)}
        </div>
    </div>, document.body);
}
