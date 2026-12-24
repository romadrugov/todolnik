import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, Trash2, X } from 'lucide-react';
import BarColor from '../BarColor';
import EditorWindow from '../EditorWindow';
import { guardBack } from '../../utils/leaveGuard';
import { logger } from '../../utils/logger';
import { motionAllowed } from '../feed/motion';
import { Segments } from './fields';

/** Closes the editor once, and asks first when something would be lost. The "back" of the browser and of the phone asks too,
 * unless it only closes a layer with a history entry of its own (`isLayerOpen`).
 * An editor that is not a screen of the app gives `onBack`: it gets a history entry while it is open and takes every "back" itself. */
export function useEditorClose(isDirty: boolean, onDone: () => void, isLayerOpen = false, onBack?: () => void) {
    const [isAsking, setIsAsking] = useState(false);
    const isLeaving = useRef(false);
    const latest = useRef({ isDirty, onDone, isLayerOpen, onBack });
    latest.current = { isDirty, onDone, isLayerOpen, onBack };

    /** A save can finish after the window was closed: do not navigate a second time. */
    const leave = useCallback(() => {
        if (isLeaving.current) return;
        isLeaving.current = true;
        latest.current.onDone();
    }, []);
    const requestClose = useCallback(() => { if (latest.current.isDirty) setIsAsking(true); else leave(); }, [leave]);

    useEffect(() => {
        isLeaving.current = false;
        const isLayer = !!latest.current.onBack;
        if (isLayer && !window.history.state?.editorLayer) window.history.pushState({ ...window.history.state, editorLayer: true }, '');
        const release = guardBack(() => !isLeaving.current && (!!latest.current.onBack || (latest.current.isDirty && !latest.current.isLayerOpen)),
            () => { if (latest.current.onBack) latest.current.onBack(); else setIsAsking(true); });
        return () => {
            isLeaving.current = true;
            release();
            // The entry goes with the editor, unless the app is already elsewhere or strict mode has mounted the editor again.
            if (isLayer) setTimeout(() => { if (isLeaving.current && window.history.state?.editorLayer) window.history.back(); });
        };
    }, []);

    return { isAsking, stay: () => setIsAsking(false), leave, requestClose };
}
/** Lets the check mark on the save button be seen before the editor closes. */
export const savedPause = () => new Promise<void>(resolve => { if (motionAllowed()) setTimeout(resolve, 450); else resolve(); });

/** Runs a save or a delete, shows how it goes and closes the editor after it. A failure leaves the editor open. */
export function useEditorSave(kind: EditorKind, leave: () => void) {
    const [progress, setProgress] = useState<'saving' | 'saved' | null>(null);
    const [error, setError] = useState('');
    const fail = (done: string, reason: unknown) => {
        logger.error(`The ${kind} was not ${done}`, reason, 'useEditorSave');
        const message = reason instanceof Error ? reason.message : '';
        setProgress(null);
        setError(`the ${kind} was not ${done}${message ? `: ${message}` : '. try again.'}`);
    };
    const save = async (action: () => Promise<unknown>) => {
        setProgress('saving');
        setError('');
        try {
            await action();
            setProgress('saved');
            await savedPause();
            leave();
        } catch (reason) { fail('saved', reason); }
    };
    const remove = async (action: () => Promise<unknown>) => {
        setError('');
        try { await action(); leave(); } catch (reason) { fail('deleted', reason); }
    };
    return { progress, error, save, remove };
}

const Dialog = ({ title, text, no, yes, onNo, onYes, isYesMain }: {
    title: string; text: React.ReactNode; no: string; yes: string; onNo: () => void; onYes: () => void; isYesMain?: boolean;
}) => <div className="ed-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
    <BarColor color="rgb(0 0 0 / .42)" />
    <div>
        <h2>{title}</h2>
        <p>{text}</p>
        <div className="ed-dialog-actions">
            {/* The safe answer has the focus. */}
            <button type="button" className={isYesMain ? 'ed-tonal' : 'ed-main'} onClick={onNo} autoFocus>{no}</button>
            <button type="button" className={isYesMain ? 'ed-main' : 'ed-tonal'} onClick={onYes}>{yes}</button>
        </div>
    </div>
</div>;

export type SaveState = 'ready' | 'missing' | 'unchanged' | 'blocked' | 'saving' | 'saved';
export type EditorKind = 'task' | 'habit' | 'subtask' | 'list';

/** Everything around the fields: the header, two columns (one under the other on a phone), the buttons and the questions. */
export default function EditorFrame({ kind, isNew, tone, windowed, isStill = false, name, close, closeLayer, onSwitchKind, onDelete, deleteNote = 'will be gone for good.', save, notice, main, more }: {
    kind: EditorKind; isNew: boolean; tone: string; windowed: boolean;
    /** Opened by the switch between task and habit: the window is already there. */
    isStill?: boolean;
    name: string;
    close: ReturnType<typeof useEditorClose>;
    /** Closes what is open inside the form. Returns false when nothing was. */
    closeLayer: () => boolean;
    onSwitchKind?: () => void;
    onDelete?: () => Promise<void>;
    /** What the question about deleting says after the name. */
    deleteNote?: string;
    save: { state: SaveState; label: string; onClick: () => void };
    notice?: string;
    main: React.ReactNode;
    /** The second column. Without it the window is smaller. */
    more?: React.ReactNode;
}) {
    const [isDeleting, setIsDeleting] = useState(false);
    const title = `${isNew ? 'new' : 'edit'} ${kind}`;
    const isBusy = save.state === 'saving' || save.state === 'saved';
    const closeNestedLayer = () => {
        if (close.isAsking) close.stay();
        else if (isDeleting) setIsDeleting(false);
        else return closeLayer();
        return true;
    };
    return <EditorWindow windowed={windowed} label={title} panelClassName={`ed ${tone} ${isStill ? 'is-still' : ''}`} isStill={isStill} windowClassName={more ? undefined : `editor-window is-small is-${kind}`}
        onRequestClose={close.requestClose} closeNestedLayer={closeNestedLayer}>
        {!windowed && <BarColor color="var(--ed-page)" />}
        <div className="ed-head">
            <button type="button" className="fd-icon" aria-label="close" onClick={close.requestClose}><X size={24} aria-hidden="true" /></button>
            {isNew && onSwitchKind
                ? <Segments className="ed-kind" label="what to create" value={kind} options={[{ value: 'task', label: 'task' }, { value: 'habit', label: 'habit' }]}
                    onChange={next => { if (next !== kind && !isBusy) onSwitchKind(); }} />
                : <h1>{title}</h1>}
        </div>
        <div className="ed-columns"><div>{main}</div>{more && <div>{more}</div>}</div>
        {notice && <p className="ed-notice" role="alert">{notice}</p>}
        <div className="ed-foot">
            {onDelete && <button type="button" className="ed-tonal" disabled={isBusy} onClick={() => setIsDeleting(true)}><Trash2 size={20} aria-hidden="true" />delete</button>}
            <button type="button" className={`ed-main ${save.state === 'ready' || isBusy ? '' : 'is-waiting'}`} disabled={isBusy || save.state === 'unchanged' || save.state === 'blocked'} onClick={save.onClick}>
                {save.state === 'saving' ? <LoaderCircle size={24} className="animate-spin" aria-label="saving" />
                    : save.state === 'saved' ? <Check size={26} strokeWidth={3} aria-label="saved" /> : save.label}
            </button>
        </div>
        {close.isAsking && <Dialog title="leave without saving?" text="what you changed here will be lost." no="keep editing" yes="leave" onNo={close.stay} onYes={close.leave} />}
        {isDeleting && onDelete && <Dialog title={`delete this ${kind}?`} text={<>“<span className="user-text">{name}</span>” {deleteNote}</>} isYesMain
            no="keep" yes="delete" onNo={() => setIsDeleting(false)} onYes={() => { setIsDeleting(false); void onDelete(); }} />}
    </EditorWindow>;
}
