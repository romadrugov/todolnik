import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, List as ListIcon, Users } from 'lucide-react';
import { isEqual } from 'lodash-es';
import type { List } from '../../types';
import { useStore } from '../../context/AppContext';
import { getAppSettings } from '../../utils/appSettings';
import { accentListColor, feedTone, listColorOptions } from '../../utils/listColors';
import { badgeShape } from '../feed/ui';
import EditorFrame, { useEditorClose, useEditorSave, type SaveState } from './EditorFrame';
import { ColorField, Group, NameFields } from './fields';

const tasksText = (count: number) => count === 0 ? 'no tasks yet' : `${count} ${count === 1 ? 'task' : 'tasks'}`;

/** Creates or changes a list: its name, color and people. */
const ListEditor: React.FC<{
    /** Null makes a new list. */
    list: List | null;
    taskCount: number; isOwner: boolean; windowed: boolean; onDone: () => void;
    onOpenPeople: () => void;
    /** Given while the window with the people of the list is open over this one. */
    onClosePeople?: () => void;
}> = ({ list, taskCount, isOwner, windowed, onDone, onOpenPeople, onClosePeople }) => {
    const { lists, user, getListRole, addList, updateList, deleteList } = useStore();
    const isNew = !list;
    const [initial] = useState(() => {
        if (list) return { title: list.name, color: list.color, textColor: list.textColor };
        // A color that no other list has, while there is one. The one of the accent comes first.
        const accent = accentListColor(getAppSettings().accent);
        const { color, textColor } = [accent, ...listColorOptions].find(option => !lists.some(item => feedTone(item.color) === feedTone(option.color))) ?? accent;
        return { title: '', color, textColor };
    });
    const [form, setForm] = useState(initial);
    const set = (change: Partial<typeof form>) => setForm(current => ({ ...current, ...change }));
    const [isMissing, setIsMissing] = useState(false);
    const nameRef = useRef<HTMLTextAreaElement>(null);

    // The owner and admins may change a list. For the others it stays closed until their role is known.
    const [isAdmin, setIsAdmin] = useState(false);
    const listId = list?.id;
    const userId = user?.id;
    useEffect(() => {
        if (isOwner || !listId || !userId) return;
        let isCurrent = true;
        getListRole(listId, userId).then(role => { if (isCurrent) setIsAdmin(role === 'admin'); }, () => { if (isCurrent) setIsAdmin(false); });
        return () => { isCurrent = false; };
    }, [isOwner, listId, userId, getListRole]);
    const canEdit = isOwner || isAdmin;

    const isDirty = !isEqual(form, initial);
    // "Back" closes what is on top, not the screen under the editor.
    const close = useEditorClose(isDirty, onDone, false, () => { if (onClosePeople) onClosePeople(); else close.requestClose(); });
    const { progress, error, save, remove } = useEditorSave('list', close.leave);

    const name = form.title.trim();
    const submit = () => {
        if (progress || !canEdit) return;
        if (!name) {
            // The class has to go away first for the card to shake again.
            setIsMissing(false);
            requestAnimationFrame(() => setIsMissing(true));
            nameRef.current?.focus();
            return;
        }
        if (!isNew && !isDirty) return;
        const { color, textColor } = form;
        void save(() => list ? updateList({ ...list, name, color, textColor }) : addList({ name, color, textColor }));
    };
    const state: SaveState = progress ?? (!canEdit ? 'blocked' : !name ? 'missing' : !isNew && !isDirty ? 'unchanged' : 'ready');
    const label = !canEdit ? 'view only' : !name ? 'name the list first' : state === 'unchanged' ? 'no changes yet' : isNew ? 'create list' : 'save list';
    const people = list?.sharedWithAvatars?.length ?? 0;

    return <EditorFrame kind="list" isNew={isNew} windowed={windowed} name={list?.name ?? ''} close={close}
        closeLayer={() => { onClosePeople?.(); return !!onClosePeople; }}
        onDelete={list && isOwner ? () => remove(() => deleteList(list.id)) : undefined}
        deleteNote={taskCount ? `and its ${tasksText(taskCount)} will be gone for good.` : undefined}
        save={{ state, label, onClick: submit }} notice={error} main={<>
            <div className={`ed-card ${feedTone(form.color)} ${isMissing ? 'is-missing' : ''}`}>
                <div className="ed-card-top">
                    <div>
                        <NameFields inputRef={nameRef} placeholder="name the list" title={form.title} hasFocus={isNew} isReadOnly={!canEdit} onEnter={submit} onChange={set} />
                        <p className="ed-summary">{isNew ? 'its tasks will be in this color' : tasksText(taskCount)}</p>
                    </div>
                    <span className={`ed-badge is-letter fd-shape fd-num user-text ${list ? badgeShape(list.id) : 'shape-cookie'}`} aria-hidden="true">{name ? [...name][0].toUpperCase() : <ListIcon size={28} />}</span>
                </div>
            </div>
            <Group title="color"><div className="ed-row"><ColorField value={form.color} isDisabled={!canEdit} onChange={({ color, textColor }) => set({ color, textColor })} /></div></Group>
            {list && <Group title="people"><div className="ed-row">
                <button type="button" className="ed-line" onClick={onOpenPeople}>
                    <Users size={22} aria-hidden="true" />
                    <span className="is-grow">{isOwner ? 'share this list' : 'who has access'}</span>
                    <span className={`ed-value ${list.isShared ? 'is-set' : ''}`}>{!list.isShared ? 'only you' : people > 1 ? `${people} people` : 'shared'}</span>
                    <ChevronRight size={20} aria-hidden="true" />
                </button>
            </div></Group>}
        </>} />;
};

export default ListEditor;
