import React, { useEffect, useRef, useState } from 'react';
import { mergeHomeOrder, moveHomeItem, orderVisibleHomeItems, readHomeOrder, saveHomeOrder, type HomeItem } from '../utils/unifiedHome';

type Props = { items: HomeItem[]; allIds: string[]; userId: string; empty?: React.ReactNode; };
const interactive = (target: EventTarget | null) => (target as HTMLElement | null)?.closest('button,input,textarea,select,a,[role="button"],[contenteditable]');

export default function MixedHomeList({ items, allIds, userId, empty }: Props) {
    const [saved, setSaved] = useState(() => readHomeOrder(userId));
    const fullOrder = mergeHomeOrder(saved, allIds);
    const itemMap = new Map(items.map(item => [item.id, item.node]));
    const visible = orderVisibleHomeItems(fullOrder, items);
    const completed = new Set(items.filter(item => item.completed).map(item => item.id));
    const host = useRef<HTMLDivElement>(null);
    const [dragged, setDragged] = useState<string | null>(null);
    const [over, setOver] = useState<string | null>(null);
    const active = useRef<string | null>(null);
    const target = useRef<string | null>(null);
    const latest = useRef({ fullOrder, visible, completed });
    latest.current = { fullOrder, visible, completed };
    const touch = useRef<{ id: string; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
    const frame = useRef(0);
    const point = useRef({ x: 0, y: 0 });
    const move = (from: string, to: string) => {
        const { fullOrder, visible, completed } = latest.current;
        if (completed.has(from) !== completed.has(to)) return;
        const group = visible.filter(id => completed.has(id) === completed.has(from));
        const next = moveHomeItem(fullOrder, group, from, to);
        setSaved(next); saveHomeOrder(userId, next);
    };
    const begin = (id: string) => { active.current = id; target.current = id; setDragged(id); setOver(id); if(host.current) host.current.dataset.reordering = 'true'; };
    const hover = (id: string) => {
        if (active.current && latest.current.completed.has(active.current) !== latest.current.completed.has(id)) { target.current = active.current; setOver(active.current); return; }
        target.current = id; setOver(id);
    };
    const finish = (commit: boolean) => {
        if (commit && active.current && target.current) move(active.current, target.current);
        if (touch.current) clearTimeout(touch.current.timer);
        touch.current = null; active.current = null; target.current = null;
        cancelAnimationFrame(frame.current); setDragged(null); setOver(null);
        if(host.current) delete host.current.dataset.reordering;
    };
    const hitTest = () => {
        const el = document.elementFromPoint(point.current.x, point.current.y)?.closest<HTMLElement>('[data-home-id]');
        if (el && host.current?.contains(el) && el.dataset.homeId) hover(el.dataset.homeId);
    };
    const autoScroll = () => {
        if (!active.current || !touch.current) return;
        const scroll = host.current?.closest<HTMLElement>('[data-home-scroll]');
        if (scroll) {
            const rect = scroll.getBoundingClientRect();
            const delta = point.current.y < rect.top + 44 ? -9 : point.current.y > rect.bottom - 44 ? 9 : 0;
            if (delta) { scroll.scrollTop += delta; hitTest(); }
        }
        frame.current = requestAnimationFrame(autoScroll);
    };
    useEffect(() => {
        const onMove = (event: TouchEvent) => {
            if (!touch.current) return;
            if (event.touches.length !== 1) { finish(false); return; }
            const t = event.touches[0]; point.current = {x:t.clientX,y:t.clientY};
            if (!active.current) {
                if (Math.hypot(t.clientX - touch.current.x, t.clientY - touch.current.y) > 9) finish(false);
                return;
            }
            if (event.cancelable) event.preventDefault();
            hitTest();
        };
        const onEnd = (event: TouchEvent) => {
            if (!touch.current) return;
            if (active.current && event.cancelable) event.preventDefault();
            finish(!!active.current);
        };
        const onCancel = () => { if(touch.current) finish(false); };
        const onStart = (event: TouchEvent) => { if (touch.current && event.touches.length !== 1) finish(false); };
        document.addEventListener('touchstart', onStart, true);
        document.addEventListener('touchmove', onMove, {passive:false, capture:true});
        document.addEventListener('touchend', onEnd, {passive:false, capture:true});
        document.addEventListener('touchcancel', onCancel, true);
        return () => {
            document.removeEventListener('touchstart', onStart, true);
            document.removeEventListener('touchmove', onMove, true);
            document.removeEventListener('touchend', onEnd, true);
            document.removeEventListener('touchcancel', onCancel, true);
            if (touch.current) clearTimeout(touch.current.timer);
            cancelAnimationFrame(frame.current);
        };
    }, [userId]);
    return <div ref={host} className="space-y-3" aria-label="today items">
        {visible.length === 0 ? empty : visible.map((id,index) => <div key={id} data-home-id={id} data-completed={completed.has(id) ? "true" : undefined}
            draggable tabIndex={0} aria-label="reorder card" className={`relative cursor-grab rounded-2xl outline-offset-2 ${dragged === id ? 'opacity-45' : over === id && dragged ? 'ring-2 ring-primary-light dark:ring-primary-dark' : ''}`}
            style={{userSelect:'none', WebkitTouchCallout:'none'}}
            onContextMenu={e => { if (touch.current) e.preventDefault(); }}
            onDragStart={e => { if(e.target !== e.currentTarget) return; if (!host.current?.contains(e.target as Node) || interactive(e.target) || touch.current) { e.preventDefault(); return; } e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/plain',''); begin(id); }}
            onDragOverCapture={e => { if (!active.current) return; e.stopPropagation(); e.preventDefault(); e.dataTransfer.dropEffect='move'; hover(id); }}
            onDropCapture={e => { if (!active.current) return; e.stopPropagation(); e.preventDefault(); finish(true); }}
            onDragEnd={e => { if(e.target === e.currentTarget) finish(false); }}
            onTouchStart={e => {
                if (e.touches.length !== 1 || interactive(e.target) || !host.current?.contains(e.target as Node) || (e.target as HTMLElement).closest('[draggable=true]') !== e.currentTarget) return;
                if (touch.current) clearTimeout(touch.current.timer);
                const t = e.touches[0]; point.current = {x:t.clientX,y:t.clientY};
                touch.current = {id, x:t.clientX,y:t.clientY,timer:setTimeout(() => { begin(id); autoScroll(); }, 420)};
            }}
            onKeyDown={e => {
                if (e.target !== e.currentTarget || !e.altKey) return;
                const to = e.key === 'ArrowUp' ? visible[index-1] : e.key === 'ArrowDown' ? visible[index+1] : undefined;
                if (to) { e.preventDefault(); move(id,to); }
            }}>{itemMap.get(id)}</div>)}
    </div>;
}
