import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, MoreVertical, type LucideIcon } from 'lucide-react';
import type { Urgency } from '../../types';
import { motionAllowed, useJustTurnedOn } from './motion';

/** Building blocks of lists, tasks and habits (Material 3 Expressive). Styles: feed.css. */

const BADGE_SHAPES = ['cookie', 'sunny', 'flower', 'clover', 'gem'];
/** A shape that always belongs to the same list. */
export const badgeShape = (id: string): string => {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return `shape-${BADGE_SHAPES[hash % BADGE_SHAPES.length]}`;
};
export const Badge = ({ id, name }: { id: string; name: string }) =>
    <span className={`fd-badge fd-shape fd-num user-text ${badgeShape(id)}`} aria-hidden="true">{([...name.trim()][0] ?? '?').toUpperCase()}</span>;

export const Fold = ({ open, children }: { open: boolean; children: React.ReactNode }) =>
    <div className={`fd-fold ${open ? '' : 'is-shut'}`}><div>{children}</div></div>;

export const Chevron = ({ open, size = 24 }: { open: boolean; size?: number }) =>
    <span className={`fd-chevron ${open ? 'is-open' : ''}`} aria-hidden="true"><ChevronDown size={size} /></span>;

/** Priority is the shape of the checkbox. */
export const URGENCY_SHAPE = { none: 'shape-circle', low: 'shape-flower', medium: 'shape-cookie', urgent: 'shape-burst' } as const;

export function TaskCheck({ checked, urgency, label, onToggle }: { checked: boolean; urgency?: Urgency; label: string; onToggle?: () => void }) {
    const pop = useJustTurnedOn(checked);
    const lastTap = useRef(0);
    const shape = checked ? 'shape-cookie' : URGENCY_SHAPE[urgency ?? 'none'];
    return <button type="button" className={`fd-check is-${urgency ?? 'none'} ${checked ? 'is-on' : ''} ${pop ? 'is-pop' : ''}`} aria-label={label} disabled={!onToggle}
        onClick={event => {
            event.stopPropagation();
            // A second tap right after the first is an accident, not a change of mind.
            if (event.timeStamp - lastTap.current < 350) return;
            lastTap.current = event.timeStamp;
            onToggle?.();
        }}>
        <span className={`is-outer fd-shape ${shape}`}><span className={`is-inner fd-shape ${shape}`} /></span>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9.5l3.5 3.5L14 6" /></svg>
    </button>;
}

export type Person = { userId: string; avatarUrl?: string | null };
export const People = ({ people, title }: { people: Person[]; title: string }) => people.length === 0 ? null :
    <span className="fd-people" title={title}>
        {people.slice(0, 4).map(person => <span key={person.userId}>{person.avatarUrl ? <img src={person.avatarUrl} alt="" referrerPolicy="no-referrer" /> : '?'}</span>)}
    </span>;

export type MenuAction = { label: string; icon: LucideIcon; danger?: boolean; onClick: () => void };
/** Three-dot button with a menu under it. */
export function ActionsMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const close = (event: Event) => {
            if (event instanceof KeyboardEvent ? event.key === 'Escape' : !box.current?.contains(event.target as Node)) setOpen(false);
        };
        document.addEventListener('mousedown', close);
        document.addEventListener('keydown', close);
        return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
    }, [open]);
    if (!actions.length) return null;
    return <div ref={box} onClick={event => event.stopPropagation()}>
        <button type="button" className="fd-icon" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)}><MoreVertical size={22} aria-hidden="true" /></button>
        {open && <div className="fd-menu">
            {actions.map(({ label, icon: Icon, danger, onClick }) =>
                <button key={label} type="button" className={danger ? 'is-danger' : ''} onClick={() => { setOpen(false); onClick(); }}><Icon size={20} aria-hidden="true" />{label}</button>)}
        </div>}
    </div>;
}

/** Card of the home feed: a header, rows and an optional footer. */
export function FeedGroup({ tone, badge, name, details, expanded, onToggle, actions, children }: {
    tone: string; badge: React.ReactNode; name: string; details: React.ReactNode; expanded: boolean; onToggle: () => void; actions?: React.ReactNode; children: React.ReactNode;
}) {
    return <section className={tone}>
        <div className={`fd-head ${expanded ? '' : 'is-shut'}`} onClick={onToggle}>
            {badge}
            <div className="fd-open">
                <span className="fd-name user-text">{name}</span>
                <span className="fd-sub">{details}</span>
            </div>
            {actions}
            <button type="button" className="fd-icon" aria-label={expanded ? 'Collapse' : 'Expand'} aria-expanded={expanded}
                onClick={event => { event.stopPropagation(); onToggle(); }}><Chevron open={expanded} /></button>
        </div>
        <Fold open={expanded}>{children}</Fold>
    </section>;
}

export const DoneFooter = ({ count, open, onToggle }: { count: number; open: boolean; onToggle: () => void }) => <div className="fd-slot">
    <button type="button" className="fd-foot" aria-expanded={open} aria-label={open ? 'hide completed tasks' : 'show completed tasks'} onClick={onToggle}>
        <span>{count} done</span><Chevron open={open} size={20} />
    </button>
</div>;

const WAVE_POINTS = Array.from({ length: 301 }, (_, x) => `${x} ${(8 - 3 * Math.sin((x / 15) * Math.PI)).toFixed(1)}`);
/** Wavy progress line; the straight part is what is left. */
export function Wave({ value, label }: { value: number; label: string }) {
    const fraction = Math.max(0, Math.min(1, value));
    const end = Math.round(fraction * 300);
    return <svg className="fd-wave" viewBox="0 0 300 16" preserveAspectRatio="none" role="progressbar"
        aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fraction * 100)}>
        <path d={end > 0 ? `M${WAVE_POINTS.slice(0, end + 1).join('L')}` : ''} vectorEffect="non-scaling-stroke" />
        <path d={end < 288 ? `M${end ? end + 10 : 0} 8H300` : ''} vectorEffect="non-scaling-stroke" />
    </svg>;
}

/** Shows the element being dragged as a lifted card under the cursor. */
export function setLiftedDragImage(event: React.DragEvent<HTMLElement>) {
    const source = event.currentTarget;
    const ghost = document.createElement('div');
    ghost.className = source.closest('.fd-tone')?.className ?? '';
    Object.assign(ghost.style, { position: 'absolute', top: '0', left: '-9999px', width: `${source.offsetWidth}px`, pointerEvents: 'none',
        borderRadius: '24px', overflow: 'hidden', background: 'var(--tone-item)' });
    ghost.append(source.cloneNode(true));
    document.body.append(ghost);
    const rect = source.getBoundingClientRect();
    event.dataTransfer.setDragImage(ghost, event.clientX - rect.left, event.clientY - rect.top);
    // The browser has already taken a picture of it.
    setTimeout(() => ghost.remove(), 0);
}

/** Flies from the old place to the new one after a change of the layout (FLIP). */
export function flyFrom(element: HTMLElement, dx: number, dy: number, delay = 0) {
    if (!motionAllowed() || typeof element.animate !== 'function') return;
    const style = getComputedStyle(document.documentElement);
    const start = { transform: `translate(${dx}px, ${dy}px)`, ...(delay || dy === 36 ? { opacity: 0 } : {}) };
    element.animate([start, { transform: 'none' }], {
        duration: parseFloat(style.getPropertyValue('--spring-default-time')) || 380, delay, fill: 'backwards',
        easing: style.getPropertyValue('--spring-default').trim() || 'ease-out',
    });
}
