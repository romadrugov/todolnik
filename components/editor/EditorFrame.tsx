import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, LoaderCircle, Trash2, X } from 'lucide-react';
import EditorWindow from '../EditorWindow';
import { guardBack } from '../../utils/leaveGuard';
import { motionAllowed } from '../feed/motion';
import { Segments } from './fields';

/** Closes the editor once, and asks first when something would be lost. The "back" of the browser and of the phone asks too,
 * unless it only closes a layer with a history entry of its own (`isLayerOpen`). */
export function useEditorClose(isDirty: boolean, onDone: () => void, isLayerOpen = false) {
    const [isAsking, setIsAsking] = useState(false);
    const isLeaving = useRef(false);
    const latest = useRef({ isDirty, onDone, isLayerOpen });
    latest.current = { isDirty, onDone, isLayerOpen };

    /** A save can finish after the window was closed: do not navigate a second time. */
    const leave = useCallback(() => {
        if (isLeaving.current) return;
        isLeaving.current = true;
        latest.current.onDone();
    }, []);
    const requestClose = useCallback(() => { if (latest.current.isDirty) setIsAsking(true); else leave(); }, [leave]);

    useEffect(() => {
        isLeaving.current = false;
        const release = guardBack(() => !isLeaving.current && latest.current.isDirty && !latest.current.isLayerOpen, () => setIsAsking(true));
        return () => { isLeaving.current = true; release(); };
    }, []);

    return { isAsking, stay: () => setIsAsking(false), leave, requestClose };
}
/** Lets the check mark on the save button be seen before the editor closes. */
export const savedPause = () => new Promise<void>(resolve => { if (motionAllowed()) setTimeout(resolve, 450); else resolve(); });

const Dialog = ({ title, text, no, yes, onNo, onYes, isYesMain }: {
    title: string; text: React.ReactNode; no: string; yes: string; onNo: () => void; onYes: () => void; isYesMain?: boolean;
}) => <div className="ed-dialog" role="alertdialog" aria-modal="true" aria-label={title}>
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
export type EditorKind = 'task' | 'habit';

/** Everything around the fields: the header, two columns (one under the other on a phone), the buttons and the questions. */
export default function EditorFrame({ kind, isNew, tone, windowed, isStill, name, close, closeLayer, onSwitchKind, onDelete, save, notice, main, more }: {
    kind: EditorKind; isNew: boolean; tone: string; windowed: boolean;
    /** Opened by the switch between task and habit: the window is already there. */
    isStill: boolean;
    name: string;
    close: ReturnType<typeof useEditorClose>;
    /** Closes what is open inside the form. Returns false when nothing was. */
    closeLayer: () => boolean;
    onSwitchKind?: () => void;
    onDelete?: () => Promise<void>;
    save: { state: SaveState; label: string; onClick: () => void };
    notice?: string;
    main: React.ReactNode; more: React.ReactNode;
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
    return <EditorWindow windowed={windowed} label={title} panelClassName={`ed ${tone} ${isStill ? 'is-still' : ''}`} isStill={isStill}
        onRequestClose={close.requestClose} closeNestedLayer={closeNestedLayer}>
        <div className="ed-head">
            <button type="button" className="fd-icon" aria-label="close" onClick={close.requestClose}><X size={24} aria-hidden="true" /></button>
            {isNew && onSwitchKind
                ? <Segments className="ed-kind" label="what to create" value={kind} options={[{ value: 'task', label: 'task' }, { value: 'habit', label: 'habit' }]}
                    onChange={next => { if (next !== kind && !isBusy) onSwitchKind(); }} />
                : <h1>{title}</h1>}
        </div>
        <div className="ed-columns"><div>{main}</div><div>{more}</div></div>
        {notice && <p className="ed-notice" role="alert">{notice}</p>}
        <div className="ed-foot">
            {onDelete && <button type="button" className="ed-tonal" disabled={isBusy} onClick={() => setIsDeleting(true)}><Trash2 size={20} aria-hidden="true" />delete</button>}
            <button type="button" className={`ed-main ${save.state === 'ready' || isBusy ? '' : 'is-waiting'}`} disabled={isBusy || save.state === 'unchanged' || save.state === 'blocked'} onClick={save.onClick}>
                {save.state === 'saving' ? <LoaderCircle size={24} className="animate-spin" aria-label="saving" />
                    : save.state === 'saved' ? <Check size={26} strokeWidth={3} aria-label="saved" /> : save.label}
            </button>
        </div>
        {close.isAsking && <Dialog title="leave without saving?" text="what you changed here will be lost." no="keep editing" yes="leave" onNo={close.stay} onYes={close.leave} />}
        {isDeleting && onDelete && <Dialog title={`delete this ${kind}?`} text={<>“<span className="user-text">{name}</span>” will be gone for good.</>} isYesMain
            no="keep" yes="delete" onNo={() => setIsDeleting(false)} onYes={() => { setIsDeleting(false); void onDelete(); }} />}
    </EditorWindow>;
}
