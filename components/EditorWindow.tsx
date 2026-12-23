import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface EditorWindowProps {
    /** Desktop: a window over the current screen. Otherwise the editor fills the screen. */
    windowed: boolean;
    label: string;
    onRequestClose: () => void;
    /** Closes the topmost open menu or dialog of the editor. Returns false when nothing was open. */
    closeNestedLayer: () => boolean;
    /** Size of the desktop window. */
    windowClassName?: string;
    children: React.ReactNode;
}

/** Frame of the task and habit editors and of settings. The element tree is the same in both
 * modes, so resizing the browser does not remount the form and lose a draft. */
export default function EditorWindow({ windowed, label, onRequestClose, closeNestedLayer, windowClassName = 'editor-window', children }: EditorWindowProps) {
    const pressedBackdropRef = useRef(false);
    const escapeRef = useRef<() => void>(() => {});
    escapeRef.current = () => { if (!closeNestedLayer()) onRequestClose(); };

    useEffect(() => {
        if (!windowed) return;
        // Capture phase: decide before nested menus react to the same key press.
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.isComposing) return;
            // These layers keep their own state and close themselves.
            if (document.querySelector('[data-editor-layer]')) return;
            event.preventDefault();
            event.stopPropagation();
            escapeRef.current();
        };
        window.addEventListener('keydown', onKeyDown, true);
        return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [windowed]);

    return (
        <div
            className={windowed ? 'editor-backdrop fixed inset-0 z-40 flex items-center justify-center bg-black/40 animate-fade-in' : 'contents'}
            // Close only when the press started on the backdrop, not when a text selection ends there.
            onMouseDown={event => { pressedBackdropRef.current = event.target === event.currentTarget; }}
            onClick={event => {
                if (windowed && pressedBackdropRef.current && event.target === event.currentTarget) onRequestClose();
            }}
        >
            <div
                role={windowed ? 'dialog' : undefined}
                aria-modal={windowed || undefined}
                aria-label={windowed ? label : undefined}
                className={`${windowed ? `${windowClassName} relative shadow-xl` : 'desktop-panel fixed inset-0'} flex flex-col bg-surface-light dark:bg-surface-dark overflow-hidden`}
            >
                {children}
            </div>
        </div>
    );
}

export const EditorWindowTitle = ({ children }: { children: React.ReactNode }) => (
    <h2 className="text-title-large text-on-surface-light dark:text-on-surface-dark">{children}</h2>
);

export const EditorCloseButton = ({ onClick }: { onClick: () => void }) => (
    <button type="button" aria-label="close" onClick={onClick} className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 ripple flex-shrink-0">
        <X size={20} className="text-on-surface-variant-light dark:text-on-surface-variant-dark" aria-hidden="true" />
    </button>
);
