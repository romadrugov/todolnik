import { useHomePreferences } from '../context/HomePreferencesContext';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flyFrom } from './feed/ui';
import { homeGridPositions, homeMasonryPositions } from '../utils/homeGrid';
import { useAppSettings } from '../utils/appSettings';
import { mergeHomeOrder, moveHomeItem, orderVisibleHomeItems, readHomeOrder, saveHomeOrder, type HomeItem } from '../utils/unifiedHome';

type Props = {
    items: HomeItem[]; allIds: string[]; userId: string; empty?: React.ReactNode;
    /** Cards rise when the day changes, unless a swipe already moves the whole feed. */
    day?: string; isSwiping?: boolean;
};
const interactive = (target: EventTarget | null) => {
    const control = (target as HTMLElement | null)?.closest('button,input,textarea,select,a,[role="button"],[contenteditable]');
    return control && !control.hasAttribute('data-home-drag-surface');
};

export default function MixedHomeList({ items: given, allIds, userId, empty, day, isSwiping }: Props) {
    const preferences = useHomePreferences();
    const { doneLast } = useAppSettings();
    // Without the move a completed card is like any other: it keeps its place, its neighbour and can be dragged anywhere.
    const items = doneLast ? given : given.map(item => ({ ...item, completed: false }));
    const [localSaved, setSaved] = useState(() => readHomeOrder(userId));
    const saved = preferences?.order ?? localSaved;
    const fullOrder = mergeHomeOrder(saved, allIds);
    const itemMap = new Map(items.map(item => [item.id, item]));
    const grid = items.some(item => item.size === 'square');
    const visible = orderVisibleHomeItems(fullOrder, items);
    const completed = new Set(items.filter(item => item.completed).map(item => item.id));
    // Square cards go in pairs; one without a neighbour takes the whole row.
    const solo = new Set<string>();
    let waiting: string | null = null;
    visible.forEach((id, i) => {
        if (waiting && (itemMap.get(id)?.size !== 'square' || completed.has(id) !== completed.has(waiting))) { solo.add(waiting); waiting = null; }
        if (itemMap.get(id)?.size === 'square') waiting = waiting ? null : id;
        if (waiting && i === visible.length - 1) solo.add(waiting);
    });
    const sizeOf = (id: string) => itemMap.get(id)?.size === 'square' && !solo.has(id) ? 'square' : 'full';
    const host = useRef<HTMLDivElement>(null);
    const [dragged, setDragged] = useState<string | null>(null);
    const [over, setOver] = useState<string | null>(null);
    const active = useRef<string | null>(null);
    const target = useRef<string | null>(null);
    const latest = useRef({ fullOrder, visible, completed });
    latest.current = { fullOrder, visible, completed };
    const touch = useRef<{ id: string; x: number; y: number; grabY: number; grabX: number; element: HTMLElement; timer: ReturnType<typeof setTimeout> } | null>(null);
    const suppressClickUntil = useRef(0);
    const lifted = useRef(false);
    const frame = useRef(0);
    const point = useRef({ x: 0, y: 0 });
    const move = (from: string, to: string) => {
        const { fullOrder, visible, completed } = latest.current;
        if (completed.has(from) !== completed.has(to)) return;
        const group = visible.filter(id => completed.has(id) === completed.has(from));
        const next = moveHomeItem(fullOrder, group, from, to);
        if (next === fullOrder) return;
        // The person has just put the card there.
        skipFlight.current = true;
        if (preferences) preferences.setOrder(next);
        else { setSaved(next); saveHomeOrder(userId, next); }
    };
    const begin = (id: string) => { active.current = id; target.current = id; setDragged(id); setOver(id); if(host.current) host.current.dataset.reordering = 'true'; };
    const hover = (id: string) => {
        if (active.current && latest.current.completed.has(active.current) !== latest.current.completed.has(id)) { target.current = active.current; setOver(active.current); return; }
        target.current = id; setOver(id);
    };
    const cards = () => Array.from(host.current?.children ?? []).filter(
        (el): el is HTMLElement => el instanceof HTMLElement && !!el.dataset.homeId
    );
    // Only wide desktop layouts use masonry. ResizeObserver catches opening,
    // closing, font loading and task edits without remounting any card.
    const layoutKey = visible.map(id => id + ':' + sizeOf(id) + ':' + completed.has(id)).join('|');
    // Where the cards were before this change, for the flight to their new places.
    const shown = useRef({ layoutKey: '', day: '' });
    const before = useRef(new Map<string, { x: number; y: number }>());
    const skipFlight = useRef(false);
    if (shown.current.layoutKey !== layoutKey) before.current = new Map(cards().map(el => [el.dataset.homeId!, { x: el.offsetLeft, y: el.offsetTop }]));
    useLayoutEffect(() => {
        const container = host.current;
        if (!container || typeof window.matchMedia !== 'function') return;
        const media = window.matchMedia('(min-width: 1200px) and (hover: hover) and (pointer: fine)');
        const clear = () => {
            delete container.dataset.homeMasonry;
            container.style.removeProperty('--home-masonry-height');
            for (const el of cards()) {
                el.style.removeProperty('--home-card-left');
                el.style.removeProperty('--home-card-top');
                el.style.removeProperty('--home-card-width');
            }
        };
        const layout = () => {
            const elements = cards();
            if (!media.matches || !container.closest('.desktop-dashboard') || !elements.length) { clear(); return; }
            const width = container.clientWidth;
            if (!width) return;
            const gap = 16;
            const lane = (width - gap) / 2;
            // Fix widths first, then measure their natural heights at that width.
            for (const el of elements) {
                el.style.setProperty('--home-card-width', (el.dataset.homeSize === 'square' ? (lane-gap)/2 : lane) + 'px');
            }
            container.dataset.homeMasonry = 'true';
            const result = homeMasonryPositions(elements.map(el => ({
                id: el.dataset.homeId!, square: el.dataset.homeSize === 'square',
                height: el.offsetHeight, completed: el.dataset.completed === 'true',
            })), width, gap);
            for (const el of elements) {
                const pos = result.positions.get(el.dataset.homeId!)!;
                el.style.setProperty('--home-card-left', pos.x + 'px');
                el.style.setProperty('--home-card-top', pos.y + 'px');
            }
            container.style.setProperty('--home-masonry-height', result.height + 'px');
        };
        layout();
        const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(layout) : undefined;
        observer?.observe(container);
        for (const el of cards()) observer?.observe(el);
        media.addEventListener('change', layout);
        window.addEventListener('resize', layout);
        return () => {
            observer?.disconnect();
            media.removeEventListener('change', layout);
            window.removeEventListener('resize', layout);
            clear();
        };
    }, [layoutKey]);
    useLayoutEffect(() => {
        const previous = shown.current;
        shown.current = { layoutKey, day: day ?? '' };
        if (previous.day !== shown.current.day) {
            if (!isSwiping) cards().slice(0, 8).forEach((el, i) => flyFrom(el, 0, 36, i * 40));
        } else if (previous.layoutKey !== layoutKey && !skipFlight.current) {
            for (const el of cards()) {
                const old = before.current.get(el.dataset.homeId!);
                if (old && (old.x !== el.offsetLeft || old.y !== el.offsetTop)) flyFrom(el, old.x - el.offsetLeft, old.y - el.offsetTop);
            }
        }
        skipFlight.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a swipe in progress only matters when the day changes
    }, [layoutKey, day]);
    const clearTouchPreview = () => {
        if (host.current) delete host.current.dataset.touchReordering;
        for (const el of cards()) {
            el.style.removeProperty('transform');
            delete el.dataset.touchLifted;
        }
        if (touch.current) touch.current.element.draggable = true;
        lifted.current = false;
    };
    const finish = (commit: boolean) => {
        if (commit && active.current && target.current) move(active.current, target.current);
        if (touch.current) {
            clearTimeout(touch.current.timer);
            if (lifted.current) suppressClickUntil.current = Date.now() + 350;
            clearTouchPreview();
        }
        touch.current = null; active.current = null; target.current = null;
        cancelAnimationFrame(frame.current); setDragged(null); setOver(null);
        if(host.current) delete host.current.dataset.reordering;
    };
    // Keep DOM order stable until release (moving the original touch target can
    // cancel the gesture on mobile browsers). Shift peers into their future slots
    // and move the actual source card with the finger, using layout coordinates
    // unaffected by the visual transforms.
    const previewTouchOrder = () => {
        const gesture = touch.current;
        const container = host.current;
        if (!gesture || !container || !lifted.current) return;
        const elements = cards();
        const source = elements.indexOf(gesture.element);
        if (source < 0) { finish(false); return; }
        const containerRect = container.getBoundingClientRect();
        const from = elements[source];
        const fingerY = point.current.y - containerRect.top;
        const sameGroup = (el: HTMLElement) => latest.current.completed.has(el.dataset.homeId!) === latest.current.completed.has(gesture.id);
        let destination = source;
        const computedGrid = getComputedStyle(container);
        const columns = computedGrid.display === "grid" ? computedGrid.gridTemplateColumns.split(/\s+/).filter(Boolean).length : 0;
        if (container.dataset.homeMasonry === 'true' || container.dataset.homeGrid === 'true' || columns > 1) {
            const fingerX = point.current.x - containerRect.left;
            // Use actual untransformed cells, not moving preview rectangles.
            // Supports horizontal swaps in a shared row and full-width cards.
            let best = Infinity;
            for (let i=0;i<elements.length;i++) {
                const el = elements[i];
                if (!sameGroup(el)) continue;
                const dx = Math.max(el.offsetLeft-fingerX,0,fingerX-el.offsetLeft-el.offsetWidth);
                const dy = Math.max(el.offsetTop-fingerY,0,fingerY-el.offsetTop-el.offsetHeight);
                const distance = Math.hypot(dx,dy);
                if (distance < best) { best=distance;destination=i; }
            }
            target.current = elements[destination].dataset.homeId!;
            const order = elements.map(el=>({id:el.dataset.homeId!,square:el.dataset.homeSize==='square',height:el.offsetHeight,completed:el.dataset.completed==='true'}));
            const [moving] = order.splice(source,1);
            order.splice(destination,0,moving);
            const gap = parseFloat(getComputedStyle(container).columnGap) || 12;
            const positions = container.dataset.homeMasonry === "true"
                ? homeMasonryPositions(order,container.clientWidth,16).positions
                : homeGridPositions(order,container.clientWidth,gap,columns === 4 ? 4 : 2);
            for (const el of elements) {
                if (el === from) {
                    const dx = fingerX - from.offsetLeft - gesture.grabX;
                    const dy = fingerY - from.offsetTop - gesture.grabY;
                    el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
                } else {
                    const pos = positions.get(el.dataset.homeId!)!;
                    const dx = pos.x-el.offsetLeft, dy = pos.y-el.offsetTop;
                    el.style.transform = dx || dy ? `translate3d(${dx}px, ${dy}px, 0)` : '';
                }
            }
            return;
        }
        for (let i = source + 1; i < elements.length && sameGroup(elements[i]); i++) {
            if (fingerY >= elements[i].offsetTop + elements[i].offsetHeight / 2) destination = i;
        }
        for (let i = source - 1; i >= 0 && sameGroup(elements[i]); i--) {
            if (fingerY <= elements[i].offsetTop + elements[i].offsetHeight / 2) destination = i;
        }
        target.current = elements[destination].dataset.homeId!;
        const gap = source < elements.length - 1 ? elements[source + 1].offsetTop - from.offsetTop - from.offsetHeight :
            source > 0 ? from.offsetTop - elements[source - 1].offsetTop - elements[source - 1].offsetHeight : 0;
        const slot = from.offsetHeight + Math.max(0, gap);
        for (let i = 0; i < elements.length; i++) {
            const el = elements[i];
            if (i === source) {
                const dx = point.current.x - containerRect.left - from.offsetLeft - gesture.grabX;
                const dy = fingerY - from.offsetTop - gesture.grabY;
                el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;
            } else {
                const shift = destination > source && i > source && i <= destination ? -slot :
                    destination < source && i >= destination && i < source ? slot : 0;
                el.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : '';
            }
        }
    };
    const autoScroll = () => {
        if (!active.current || !touch.current) return;
        const scroll = host.current?.closest<HTMLElement>('[data-home-scroll]');
        if (scroll) {
            const rect = scroll.getBoundingClientRect();
            const delta = point.current.y < rect.top + 44 ? -9 : point.current.y > rect.bottom - 44 ? 9 : 0;
            if (delta) { scroll.scrollTop += delta; previewTouchOrder(); }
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
            previewTouchOrder();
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
            clearTouchPreview();
            cancelAnimationFrame(frame.current);
        };
    }, [userId]);
    return <div ref={host} data-home-grid={grid ? "true" : undefined} className={grid ? "mixed-home relative grid grid-cols-2 gap-3 items-start" : "mixed-home relative space-y-3"} aria-label="today items"
        onClickCapture={e => { if (Date.now() < suppressClickUntil.current) { e.preventDefault(); e.stopPropagation(); } }}>
        {visible.length === 0 ? empty : visible.map((id,index) => <div key={id} data-home-id={id} data-home-size={sizeOf(id)} data-home-solo={solo.has(id) || undefined} data-completed={completed.has(id) ? "true" : undefined} data-start-completed={completed.has(id) && index > 0 && !completed.has(visible[index-1]) ? "true" : undefined}
            draggable tabIndex={0} aria-label="reorder card" className={`relative cursor-grab rounded-[28px] outline-offset-2 min-w-0 ${grid && sizeOf(id) !== "square" ? "col-span-2" : grid && completed.has(id) && index > 0 && !completed.has(visible[index-1]) ? "col-start-1" : ""} ${dragged === id && !lifted.current ? 'opacity-45' : over === id && dragged && !lifted.current ? 'ring-2 ring-primary-light dark:ring-primary-dark' : ''}`}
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
                const element = e.currentTarget;
                const rect = element.getBoundingClientRect();
                // Disable native HTML drag only for this touch gesture. Mouse
                // dragging continues to use exactly the existing handlers.
                element.draggable = false;
                touch.current = {id, x:t.clientX,y:t.clientY, grabX:t.clientX-rect.left, grabY:t.clientY-rect.top, element,
                    timer:setTimeout(() => {
                        if (!touch.current || !host.current) return;
                        lifted.current = true;
                        host.current.dataset.touchReordering = 'true';
                        element.dataset.touchLifted = 'true';
                        begin(id);
                        previewTouchOrder();
                        autoScroll();
                    }, 420)};
            }}
            onKeyDown={e => {
                if (e.target !== e.currentTarget || !e.altKey) return;
                const to = e.key === 'ArrowUp' ? visible[index-1] : e.key === 'ArrowDown' ? visible[index+1] : undefined;
                if (to) { e.preventDefault(); move(id,to); }
            }}>{itemMap.get(id)?.node}</div>)}
    </div>;
}
