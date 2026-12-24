import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import BarColor from '../BarColor';
import { motionAllowed } from './motion';

/** Runs the action after the sheet has gone, so a card that disappears does not cut the animation. */
export type CloseSheet = (then?: () => void) => void;
/** Content that moves under the finger itself, such as a photo being cropped. It listens to touches on the document. */
const keepsTouch = (target: EventTarget) => !!(target as Element).closest?.('[data-keeps-touch]');
const stop = (event: React.SyntheticEvent) => event.stopPropagation();
const stopTouch = (event: React.TouchEvent) => { if (!keepsTouch(event.target)) event.stopPropagation(); };

/** Bottom sheet on a phone, dialog on a desktop. */
export default function Sheet({ label, className = '', onClose, children, footer }: {
    label: string; className?: string; onClose: () => void; children: (close: CloseSheet) => React.ReactNode;
    /** Stays below the scrolled content. */
    footer?: ((close: CloseSheet) => React.ReactNode) | false;
}) {
    const [leaving, setLeaving] = useState(false);
    const panel = useRef<HTMLDivElement>(null);
    const body = useRef<HTMLDivElement>(null);
    const grab = useRef<HTMLDivElement>(null);
    const scrim = useRef<HTMLDivElement>(null);
    const root = useRef<HTMLDivElement>(null);
    const done = useRef(false);
    const latestClose = useRef(onClose);
    latestClose.current = onClose;

    const close = useCallback<CloseSheet>(then => {
        if (done.current) return;
        done.current = true;
        const finish = () => { latestClose.current(); then?.(); };
        if (!motionAllowed()) { finish(); return; }
        // The panel leaves from wherever the finger has left it.
        for (const element of [panel.current, scrim.current]) element?.removeAttribute('style');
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
            // The action may already have moved the focus, for example to a new input.
            const isFree = !document.activeElement || document.activeElement === document.body;
            if (isFree && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
        };
    }, [close]);

    // A phone draws its keyboard over the page, so the sheet has to step up.
    useEffect(() => {
        const view = window.visualViewport;
        if (!view) return;
        const place = () => {
            const covered = view.scale > 1.01 ? 0 : Math.round(window.innerHeight - view.height - view.offsetTop);
            // Less than that is a toolbar of the browser.
            const keyboard = `${covered > 100 ? covered : 0}px`;
            if (keyboard === root.current?.style.getPropertyValue('--fd-keyboard')) return;
            root.current?.style.setProperty('--fd-keyboard', keyboard);
            // The sheet is lower now, so the field may have gone out of its sight.
            const field = document.activeElement;
            if (covered > 100 && field instanceof HTMLInputElement && body.current?.contains(field)) field.scrollIntoView?.({ block: 'center' });
        };
        place();
        view.addEventListener('resize', place);
        view.addEventListener('scroll', place);
        return () => { view.removeEventListener('resize', place); view.removeEventListener('scroll', place); };
    }, []);

    // Pulling the sheet down. Native listeners: React's touchmove is passive, so it cannot stop
    // the browser from taking the gesture over for scrolling or for a page reload.
    useEffect(() => {
        const sheet = panel.current!;
        let from: { x: number; y: number; onGrab: boolean } | null = null;
        /** Where the finger has been for the last tenth of a second: its speed at the end. */
        let trail: { y: number; at: number }[] = [];
        let isPulling = false;
        const move = (offset: number) => {
            sheet.style.transition = 'none';
            sheet.style.transform = `translateY(${offset}px)`;
            if (scrim.current) scrim.current.style.opacity = String(1 - offset / sheet.offsetHeight);
        };
        const onStart = (event: TouchEvent) => {
            const { clientX: x, clientY: y } = event.touches[0];
            const isDialog = !grab.current?.offsetHeight;
            from = event.touches.length === 1 && !isDialog && !keepsTouch(event.target!) ? { x, y, onGrab: grab.current!.contains(event.target as Node) } : null;
            trail = [{ y, at: event.timeStamp }];
            if (isPulling) { isPulling = false; settle(); }
        };
        const onMove = (event: TouchEvent) => {
            if (!from) return;
            const { clientX: x, clientY: y } = event.touches[0];
            if (!isPulling) {
                const down = y - from.y;
                const isDown = down > 0 && down > Math.abs(x - from.x);
                if (!from.onGrab && (!isDown || body.current!.scrollTop > 0)) {
                    // The content scrolls until the finger is lifted.
                    if (down || x !== from.x) from = null;
                    return;
                }
                isPulling = isDown;
            }
            if (event.cancelable) event.preventDefault();
            if (!isPulling) return;
            trail = [...trail.filter(point => event.timeStamp - point.at < 100), { y, at: event.timeStamp }];
            move(Math.max(0, y - from.y));
        };
        const settle = () => {
            sheet.style.transition = 'transform var(--spring-fast-time) var(--spring-fast)';
            sheet.style.transform = '';
            scrim.current?.removeAttribute('style');
        };
        const onEnd = (event: TouchEvent) => {
            if (!from || !isPulling) return;
            const last = trail[trail.length - 1];
            const offset = last.y - from.y;
            const speed = (last.y - trail[0].y) / Math.max(1, event.timeStamp - trail[0].at);
            from = null;
            isPulling = false;
            // Far enough or a flick, and not on the way back up.
            if (speed > -0.2 && (offset > Math.min(120, sheet.offsetHeight / 4) || (speed > 0.3 && offset > 16))) close();
            else settle();
        };
        sheet.addEventListener('touchstart', onStart, { passive: true });
        sheet.addEventListener('touchmove', onMove, { passive: false });
        sheet.addEventListener('touchend', onEnd);
        sheet.addEventListener('touchcancel', onEnd);
        return () => {
            sheet.removeEventListener('touchstart', onStart);
            sheet.removeEventListener('touchmove', onMove);
            sheet.removeEventListener('touchend', onEnd);
            sheet.removeEventListener('touchcancel', onEnd);
        };
    }, [close]);

    // React events pass through a portal to the card that opened the sheet, hence the stops.
    return createPortal(<div ref={root} className="font-sans" onClick={stop} onMouseDown={stop} onTouchStart={stopTouch} onTouchMove={stopTouch} onTouchEnd={stopTouch} onDragStart={stop} onKeyDown={stop}>
        {!leaving && <BarColor color="rgb(0 0 0 / .36)" bottom="var(--fd-sheet)" />}
        <div ref={scrim} className={`fd-scrim ${leaving ? 'is-leaving' : ''}`} onClick={() => close()} />
        <div ref={panel} className={`fd-sheet ${leaving ? 'is-leaving' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
            <div ref={grab} className="fd-grab" aria-hidden="true" />
            <div ref={body} className="fd-sheet-body">{children(close)}</div>
            {footer && <div className="fd-sheet-foot">{footer(close)}</div>}
        </div>
    </div>, document.body);
}
