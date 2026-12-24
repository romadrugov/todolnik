import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { TaskImage } from '../types';
import BarColor from './BarColor';
import { motionAllowed } from './feed/motion';

const parse = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };
/** Older tasks keep a photo as a plain address or as JSON text, sometimes inside `url`. */
const readPhoto = (photo: TaskImage | string): { url: string; caption: string } => {
    const { url = '', caption = '' } = (typeof photo === 'string' ? { url: photo } : photo ?? {}) as Partial<TaskImage>;
    const inner = /^\s*[[{"]/.test(url) ? parse(url) : null;
    if (typeof inner === 'string') return { url: inner, caption };
    if (inner && typeof inner === 'object' && 'url' in inner) return { url: String(inner.url ?? ''), caption: String((inner as Partial<TaskImage>).caption || caption) };
    return { url, caption };
};

const MAX_ZOOM = 4, TAP_ZOOM = 2.5;
const stop = (event: React.SyntheticEvent) => event.stopPropagation();
const distance = ([a, b]: TouchList | Touch[]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

function Viewer({ photos, initialIndex, onClose }: { photos: { url: string; caption: string }[]; initialIndex: number; onClose: () => void }) {
    const last = photos.length - 1;
    const [index, setIndex] = useState(() => Math.max(0, Math.min(last, initialIndex)));
    const [isZoomed, setIsZoomed] = useState(false);
    const [isLeaving, setIsLeaving] = useState(false);
    const [isLong, setIsLong] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const track = useRef<HTMLDivElement>(null);
    const caption = useRef<HTMLParagraphElement>(null);
    const thumbs = useRef<HTMLDivElement>(null);
    const zoom = useRef(1);
    /** The photo a button is scrolling to: the ones on the way do not count. */
    const target = useRef<number | null>(null);
    const lastTap = useRef({ at: -1000, x: 0, y: 0 });
    const latest = useRef({ index, onClose });
    latest.current = { index, onClose };

    /** The viewer has a history entry of its own, so that "back" closes it. */
    useEffect(() => {
        if (!window.history.state?.imagePreviewOpen) window.history.pushState({ ...window.history.state, imagePreviewOpen: true }, '');
        const onPop = () => latest.current.onClose();
        window.addEventListener('popstate', onPop);
        const before = document.activeElement;
        root.current?.focus({ preventScroll: true });
        return () => {
            window.removeEventListener('popstate', onPop);
            if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
        };
    }, []);
    const close = useCallback(() => {
        const finish = () => { if (window.history.state?.imagePreviewOpen) window.history.back(); else latest.current.onClose(); };
        if (!motionAllowed()) { finish(); return; }
        setIsLeaving(true);
        setTimeout(finish, 160);
    }, []);

    /** The point under the fingers stays under them. */
    const zoomTo = useCallback((wanted: number, x: number, y: number, isSmooth = false) => {
        const slide = track.current?.children[latest.current.index] as HTMLElement | undefined;
        const sheet = slide?.firstElementChild as HTMLElement | null | undefined;
        if (!slide || !sheet) return;
        const next = Math.max(1, Math.min(MAX_ZOOM, wanted));
        const box = slide.getBoundingClientRect();
        const from = zoom.current;
        const px = (slide.scrollLeft + x - box.left) / from * next, py = (slide.scrollTop + y - box.top) / from * next;
        zoom.current = next;
        slide.style.overflow = next > 1 ? 'auto' : '';
        sheet.style.width = sheet.style.height = `${next * 100}%`;
        slide.scrollLeft = px - (x - box.left);
        slide.scrollTop = py - (y - box.top);
        if (isSmooth && motionAllowed()) sheet.animate?.([{ transformOrigin: `${px}px ${py}px`, transform: `scale(${from / next})` }, { transformOrigin: `${px}px ${py}px`, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2, 0, 0, 1)' });
        setIsZoomed(next > 1);
    }, []);
    const go = useCallback((to: number) => {
        if (to < 0 || to > last || to === latest.current.index) return;
        zoomTo(1, 0, 0);
        target.current = to;
        setIndex(to);
        track.current?.scrollTo?.({ left: to * track.current.clientWidth, behavior: motionAllowed() ? 'smooth' : 'auto' });
    }, [last, zoomTo]);
    const onScroll = () => {
        const { scrollLeft, clientWidth } = track.current!;
        if (!clientWidth) return;
        const at = Math.max(0, Math.min(last, Math.round(scrollLeft / clientWidth)));
        if (target.current !== null) { if (Math.abs(scrollLeft - target.current * clientWidth) < 2) target.current = null; return; }
        if (at !== index) setIndex(at);
    };

    useLayoutEffect(() => {
        const place = () => { if (track.current) track.current.scrollLeft = latest.current.index * track.current.clientWidth; };
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, []);
    useEffect(() => { thumbs.current?.children[index]?.scrollIntoView?.({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }, [index]);
    useLayoutEffect(() => {
        setIsOpen(false);
        const text = caption.current;
        setIsLong(!!text && text.scrollHeight > text.clientHeight + 1);
    }, [index]);
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            const action = { Escape: close, ArrowLeft: () => go(latest.current.index - 1), ArrowRight: () => go(latest.current.index + 1) }[event.key];
            if (!action) return;
            event.preventDefault();
            event.stopPropagation();
            action();
        };
        document.addEventListener('keydown', onKey, true);
        return () => document.removeEventListener('keydown', onKey, true);
    }, [close, go]);

    // Two fingers zoom, one finger up or down puts the photo away. Moving between the photos and over
    // an enlarged one is plain scrolling. Native listeners: React's touchmove cannot stop the browser.
    useEffect(() => {
        const element = track.current!;
        let pinch: { distance: number; zoom: number } | null = null;
        let pull: { x: number; y: number; at: number; isOn: boolean; by: number } | null = null;
        const settle = () => {
            element.style.transition = 'transform .2s';
            element.style.transform = '';
            root.current?.style.removeProperty('--ph-shade');
        };
        const onStart = (event: TouchEvent) => {
            target.current = null;
            if (pull?.isOn) settle();
            pull = null;
            if (event.touches.length === 2) pinch = { distance: distance(event.touches) || 1, zoom: zoom.current };
            else if (event.touches.length === 1 && zoom.current === 1) pull = { x: event.touches[0].clientX, y: event.touches[0].clientY, at: event.timeStamp, isOn: false, by: 0 };
        };
        const onMove = (event: TouchEvent) => {
            if (pinch && event.touches.length === 2) {
                if (event.cancelable) event.preventDefault();
                const [a, b] = event.touches;
                zoomTo(pinch.zoom * distance(event.touches) / pinch.distance, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
                return;
            }
            if (!pull) return;
            const { clientX, clientY } = event.touches[0];
            const by = clientY - pull.y;
            if (!pull.isOn) {
                const aside = Math.abs(clientX - pull.x);
                if (Math.max(aside, Math.abs(by)) < 8) return;
                if (aside >= Math.abs(by)) { pull = null; return; }
                pull.isOn = true;
            }
            if (event.cancelable) event.preventDefault();
            pull.by = by;
            element.style.transition = 'none';
            element.style.transform = `translateY(${by}px)`;
            root.current?.style.setProperty('--ph-shade', String(Math.max(.3, 1 - Math.abs(by) / 500)));
        };
        const onEnd = (event: TouchEvent) => {
            if (event.touches.length < 2) pinch = null;
            if (!pull?.isOn) return;
            const { by, at } = pull;
            pull = null;
            const isFlick = Math.abs(by) > 30 && Math.abs(by) / Math.max(1, event.timeStamp - at) > .5;
            if (event.type === 'touchend' && (Math.abs(by) > 110 || isFlick)) close();
            else settle();
        };
        const onWheel = (event: WheelEvent) => {
            // A pinch on a touchpad comes as a wheel with Ctrl.
            if (!event.ctrlKey) return;
            event.preventDefault();
            zoomTo(zoom.current * Math.exp(-event.deltaY / 200), event.clientX, event.clientY);
        };
        element.addEventListener('touchstart', onStart, { passive: true });
        element.addEventListener('touchmove', onMove, { passive: false });
        element.addEventListener('touchend', onEnd);
        element.addEventListener('touchcancel', onEnd);
        element.addEventListener('wheel', onWheel, { passive: false });
        return () => {
            element.removeEventListener('touchstart', onStart);
            element.removeEventListener('touchmove', onMove);
            element.removeEventListener('touchend', onEnd);
            element.removeEventListener('touchcancel', onEnd);
            element.removeEventListener('wheel', onWheel);
        };
    }, [close, zoomTo]);
    const onTap = (event: React.MouseEvent) => {
        const { at, x, y } = lastTap.current;
        const isDouble = event.timeStamp - at < 320 && Math.hypot(event.clientX - x, event.clientY - y) < 40;
        lastTap.current = { at: isDouble ? -1000 : event.timeStamp, x: event.clientX, y: event.clientY };
        if (isDouble) zoomTo(zoom.current > 1 ? 1 : TAP_ZOOM, event.clientX, event.clientY, true);
    };

    /** A mouse has no fingers to drag an enlarged photo with. */
    const onDrag = (event: React.PointerEvent) => {
        if (event.pointerType !== 'mouse' || !(event.buttons & 1) || zoom.current === 1) return;
        const slide = track.current!.children[index];
        slide.scrollLeft -= event.movementX;
        slide.scrollTop -= event.movementY;
    };

    const text = photos[index].caption;
    // React events pass through a portal to the card that opened the viewer, hence the stops.
    return createPortal(<div ref={root} className={`ph font-sans ${isLeaving ? 'is-leaving' : ''} ${isZoomed ? 'is-zoomed' : ''}`} role="dialog" aria-modal="true" aria-label="photos" tabIndex={-1}
        onClick={stop} onMouseDown={stop} onTouchStart={stop} onTouchMove={stop} onTouchEnd={stop} onDragStart={stop} onKeyDown={stop}>
        {!isLeaving && <BarColor color="rgb(18 16 22)" />}
        <div className="ph-bar">
            <button type="button" className="fd-icon" aria-label="close" onClick={close}><X size={24} aria-hidden="true" /></button>
            {last > 0 && <span className="fd-num" aria-live="polite">{index + 1} of {photos.length}</span>}
        </div>
        <div className="ph-stage">
            <div ref={track} className="ph-track" onScroll={onScroll} onClick={onTap} onPointerMove={onDrag}>
                {photos.map((photo, i) => <div key={i} className="ph-slide" aria-hidden={i !== index}><div><img src={photo.url} alt={photo.caption || `photo ${i + 1}`} draggable={false} /></div></div>)}
            </div>
            {index > 0 && <button type="button" className="fd-icon ph-side" aria-label="previous photo" onClick={() => go(index - 1)}><ChevronLeft size={28} aria-hidden="true" /></button>}
            {index < last && <button type="button" className="fd-icon ph-side is-next" aria-label="next photo" onClick={() => go(index + 1)}><ChevronRight size={28} aria-hidden="true" /></button>}
        </div>
        {(text || last > 0) && <div className={`ph-foot ${last > 0 && photos.some(photo => photo.caption) ? 'has-text' : ''}`}>
            {text && <p ref={caption} key={index} className={`ph-caption user-text ${isOpen ? 'is-open' : ''}`}>{text}</p>}
            {isLong && <button type="button" className="ph-more" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>{isOpen ? 'less' : 'more'}</button>}
            {last > 0 && <div ref={thumbs} className="ph-thumbs">
                {photos.map((photo, i) => <button key={i} type="button" aria-label={`photo ${i + 1}`} aria-pressed={i === index} onClick={() => go(i)}><img src={photo.url} alt="" draggable={false} /></button>)}
            </div>}
        </div>}
    </div>, document.body);
}

/** Photos of a task over the whole screen. */
export default function ImagePreview({ images, isOpen, onClose, initialIndex = 0 }: { images: TaskImage[]; isOpen: boolean; onClose: () => void; initialIndex?: number }) {
    const photos = useMemo(() => images.map(readPhoto).filter(photo => photo.url), [images]);
    return isOpen && photos.length > 0 ? <Viewer photos={photos} initialIndex={initialIndex} onClose={onClose} /> : null;
}
