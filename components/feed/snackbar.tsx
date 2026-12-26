import React, { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../../context/AppContext';
import { logger } from '../../utils/logger';
import { motionAllowed } from './motion';

type Store = ReturnType<typeof useStore>;
/** `undo` gets the store as it is at the moment of the tap, not when the message appeared. */
type Message = { id: number; text: string; undo?: (store: Store) => Promise<unknown> | void };
type Party = { id: number; tone: string };
let state: { message: Message | null; party: Party | null } = { message: null, party: null };
let nextId = 1;
const listeners = new Set<() => void>();
const set = (next: Partial<typeof state>) => { state = { ...state, ...next }; listeners.forEach(listener => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const showSnack = (text: string, undo?: Message['undo']) => set({ message: { id: nextId++, text, undo } });
export const hideSnack = () => set({ message: null });
/** A burst of shapes for a finished day or challenge. */
export const showParty = (tone = 'tone-primary') => { if (motionAllowed()) set({ party: { id: nextId++, tone } }); };

const SHAPES = ['cookie', 'sunny', 'flower', 'clover', 'gem', 'burst'];
const PIECES = Array.from({ length: 22 }, (_, i) => {
    const angle = (i / 22) * 2 * Math.PI, distance = 130 + (i * 53) % 130;
    return {
        shape: SHAPES[i % SHAPES.length], tone: ['', 'tone-pink', 'tone-amber', 'tone-teal'][i % 4],
        style: { '--x': `${Math.round(Math.cos(angle) * distance)}px`, '--y': `${Math.round(Math.sin(angle) * distance + 60)}px`, '--r': `${120 + (i * 97) % 300}deg` } as React.CSSProperties,
    };
});

/** One per app: the place where short messages and celebrations appear. */
export default function SnackbarHost() {
    const { message, party } = useSyncExternalStore(subscribe, () => state);
    const store = useStore();
    useEffect(() => {
        if (!message) return;
        const timer = setTimeout(() => set({ message: null }), 6000);
        return () => clearTimeout(timer);
    }, [message]);
    useEffect(() => {
        if (!party) return;
        const timer = setTimeout(() => set({ party: null }), 1600);
        return () => clearTimeout(timer);
    }, [party]);
    return createPortal(<>
        {party && <div key={party.id} className={`fd-party ${party.tone}`} aria-hidden="true">
            {PIECES.map((piece, i) => <i key={i} className={`shape-${piece.shape} ${piece.tone}`} style={piece.style} />)}
        </div>}
        <div role="status" className="font-sans">
            {message && <div key={message.id} className="fd-snack">
                <span>{message.text}</span>
                {message.undo && <button type="button" onClick={() => {
                    set({ message: null });
                    Promise.resolve(message.undo?.(store)).catch(error => {
                        logger.error('Failed to undo', error, 'Snackbar');
                        showSnack('could not undo');
                    });
                }}>undo</button>}
            </div>}
        </div>
    </>, document.body);
}
