import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRightToLine, Bell, BellOff, Check, Clock, Flag, Plus, Repeat, X, RotateCcw } from 'lucide-react';
import { isEqual } from 'lodash-es';
import { v4 as uuidv4 } from 'uuid';
import type { List, ListRole, SubTask, Task, Urgency } from '../types';
import EditorFrame, { savedPause, useEditorClose, type SaveState } from '../components/editor/EditorFrame';
import { Chip, Chips, DateField, Group, MonthGrid, NameFields, RepeatField, Row, Segments, SwitchRow } from '../components/editor/fields';
import { dateText, isEveryDay, localDate, repeatText } from '../components/editor/format';
import ReminderNote from '../components/editor/ReminderNote';
import PhotoField from '../components/editor/PhotoField';
import { taskFormOf, taskOfForm, type TaskForm } from '../components/editor/taskForm';
import { Chevron, Fold, URGENCY_SHAPE } from '../components/feed/ui';
import ImagePreview from '../components/ImagePreview';
import { useStore } from '../context/AppContext';
import { getAppSettings } from '../utils/appSettings';
import { accentListColor, feedTone } from '../utils/listColors';
import { getToday, isSubtaskOnDay, toLocalISOString, withMovesOfForm } from '../utils/dateUtils';
import { deadlineText } from '../utils/deadline';
import { REMIND_OPTIONS, remindText } from '../utils/taskTime';
import { logger } from '../utils/logger';
import TitleHints from '../components/TitleHints';
import { useNotificationAccess } from './settings/NotificationsSection';
import { withSubtasksOfForm } from '../utils/subtaskCompletion';
import { broughtBack, subtaskHints, taskHints } from '../utils/titleHints';

interface AddTaskScreenProps {
    onDone: () => void;
    taskToEdit?: Partial<Task> | null;
    currentDate?: string;
    /** Desktop: shown as a window over the current screen. */
    windowed?: boolean;
    /** What was already filled in before the switch between task and habit. */
    draft?: Partial<TaskForm>;
    onSwitchKind?: (form: TaskForm) => void;
}

const TIMES = ['09:00', '12:00', '15:00', '18:00', '21:00'];
const PRIORITIES = (['none', 'low', 'medium', 'urgent'] as const).map(value =>
    ({ value, label: <>{value !== 'none' && <span className={`fd-shape ${URGENCY_SHAPE[value]}`} aria-hidden="true" />}{value}</> }));

/** The nearest usual deadlines after the day of the task. */
const deadlinePresets = (from: string) => {
    const day = (change: (date: Date) => void) => { const date = localDate(from); change(date); return toLocalISOString(date); };
    const all = [
        { label: 'friday', value: day(date => date.setDate(date.getDate() + ((5 - date.getDay() + 7) % 7 || 7))) },
        { label: 'in a week', value: day(date => date.setDate(date.getDate() + 7)) },
        { label: 'end of month', value: day(date => date.setMonth(date.getMonth() + 1, 0)) },
    ];
    return all.filter((item, i) => item.value > from && all.findIndex(other => other.value === item.value) === i);
};

/** Hours and minutes typed by hand. They are taken when the field is left. */
function TimeInputs({ value, onChange }: { value: string; onChange: (time: string) => void }) {
    const [typed, setTyped] = useState<string[] | null>(null);
    const parts = typed ?? value.split(':');
    const commit = () => {
        if (!typed) return;
        if (typed.every(part => !part)) { setTyped(null); return; }
        onChange([23, 59].map((max, i) => String(Math.min(max, Number(typed[i]) || 0)).padStart(2, '0')).join(':'));
        setTyped(null);
    };
    return <div className="ed-time">
        {['hours', 'minutes'].map((name, i) => <React.Fragment key={name}>
            {i > 0 && <b aria-hidden="true">:</b>}
            <input type="text" inputMode="numeric" aria-label={name} placeholder="––" value={parts[i]} onFocus={event => event.target.select()} onBlur={commit}
                onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                onChange={event => setTyped(parts.map((part, j) => j === i ? event.target.value.replace(/\D/g, '').slice(-2) : part))} />
        </React.Fragment>)}
        <span className="ed-hint">or type any time</span>
    </div>;
}

/** Roles in the lists of other people. A list is absent while its role is unknown. */
function useListRoles(lists: List[], userId: string | undefined, getListRole: (listId: string, userId: string) => Promise<ListRole | null>) {
    const [roles, setRoles] = useState<Record<string, ListRole | null>>({});
    const foreign = lists.filter(list => list.ownerId !== userId && list.userId !== userId).map(list => list.id).join(' ');
    useEffect(() => {
        if (!userId || !foreign) return;
        let isCurrent = true;
        for (const id of foreign.split(' ')) getListRole(id, userId)
            .then(role => { if (isCurrent) setRoles(current => ({ ...current, [id]: role })); })
            // The server checks the rights once more on save.
            .catch(error => logger.warn('Failed to read a list role', error, 'AddTaskScreen'));
        return () => { isCurrent = false; };
    }, [foreign, userId, getListRole]);
    return roles;
}

const taskError = (error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    return message ? `the task was not saved: ${message}` : 'the task was not saved. try again.';
};

const TaskEditor: React.FC<AddTaskScreenProps> = ({ onDone, taskToEdit, currentDate, windowed = false, draft, onSwitchKind }) => {
    const store = useStore();
    const latestStore = useRef(store);
    latestStore.current = store;
    const { lists, defaultListId, uploadTaskImages, user, getListRole } = store;
    const task = taskToEdit;
    const isNew = !task?.id;
    const [initial] = useState(() => taskFormOf(task, currentDate));
    const [form, setForm] = useState<TaskForm>(() => ({ ...initial, ...draft }));
    const set = (change: Partial<TaskForm>) => setForm(current => ({ ...current, ...change }));
    const [access, requestAccess] = useNotificationAccess();
    const setTime = (time: string | null) => {
        // The browser asks for permission only right after a tap, so not later, on save.
        if (time && !form.time && form.remindBefore !== null) void requestAccess();
        set({ time });
    };

    const [open, setOpen] = useState<'list' | 'repeat' | 'time' | 'deadline' | null>(null);
    const toggle = (row: typeof open) => setOpen(open === row ? null : row);
    const [newListName, setNewListName] = useState<string | null>(null);
    const [newSubtask, setNewSubtask] = useState('');
    /** The finished task that this new one turns out to be. Saving changes it instead of adding another. */
    const [returning, setReturning] = useState<Task | null>(null);
    const [preview, setPreview] = useState<number | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isMissing, setIsMissing] = useState(false);
    const [error, setError] = useState('');
    const [progress, setProgress] = useState<'saving' | 'saved' | null>(null);
    const nameRef = useRef<HTMLTextAreaElement>(null);

    // An unsaved form follows the default list, which can load later than the form.
    const listId = form.listId || (isNew && lists.some(list => list.id === defaultListId) ? defaultListId! : '');
    const list = lists.find(item => item.id === listId);
    const listName = list?.name ?? form.newLists.find(item => item.id === listId)?.name;
    const roles = useListRoles(lists, user?.id, getListRole);
    const isViewOnly = (id: string) => id in roles && roles[id] !== 'admin' && roles[id] !== 'edit';
    const canDelete = !isNew && !(listId in roles && roles[listId] !== 'edit');

    const isDirty = !isEqual(form, initial) || !!newSubtask.trim();
    const close = useEditorClose(isDirty, onDone, preview !== null);
    const isDaily = isEveryDay(form.repeat);
    const hasTitle = !!form.title.trim();

    const withNewSubtask = (subtasks: SubTask[]): SubTask[] => {
        const title = newSubtask.trim();
        return title ? [...subtasks, { id: uuidv4(), title, details: '', completedOn: [], position: Math.max(-1, ...subtasks.map(item => item.position)) + 1, carryOver: true, repeat: null }] : subtasks;
    };
    const addSubtask = () => {
        if (!newSubtask.trim()) return;
        setForm(current => ({ ...current, subtasks: withNewSubtask(current.subtasks) }));
        setNewSubtask('');
    };
    const setSubtask = (id: string, change: Partial<SubTask>) =>
        setForm(current => ({ ...current, subtasks: current.subtasks.map(item => item.id === id ? { ...item, ...change } : item) }));
    /** The day a tick is recorded for: the open day when the subtask is on it, as on the home screen. */
    const tickDay = (subtask: SubTask) => !isNew && task.dueDate && currentDate && form.dueDate === initial.dueDate &&
        isSubtaskOnDay(subtask, { ...(task as Task), repeat: form.repeat }, currentDate) ? currentDate : subtask.dueDate || form.dueDate;
    const removeSubtask = (id: string) => setForm(current => ({ ...current, subtasks: current.subtasks.filter(item => item.id !== id) }));

    const bringBack = (id: string) => {
        const old = store.tasks.find(item => item.id === id);
        if (!old) return;
        const back = broughtBack(old, form.dueDate);
        // The day is the one chosen here, and the words already typed under the name stay.
        setForm(current => ({ ...taskFormOf(back), dueDate: current.dueDate, newLists: current.newLists, details: current.details || back.details || '' }));
        setReturning(old);
        nameRef.current?.blur();
    };
    const startNew = () => { setForm(current => ({ ...initial, title: current.title, listId: current.listId, newLists: current.newLists, dueDate: current.dueDate })); setReturning(null); };

    const pickList = (id: string) => { set({ listId: id }); setOpen(null); };
    const addNewList = () => {
        const name = newListName?.trim();
        if (!name) return;
        const id = `temp-${uuidv4()}`;
        set({ newLists: [...form.newLists, { id, name }], listId: id });
        setNewListName(null);
        setOpen(null);
    };

    const pointAtMissing = () => {
        // The class has to go away first for the card to shake again.
        setIsMissing(false);
        requestAnimationFrame(() => setIsMissing(true));
        if (hasTitle) setOpen('list');
        else { nameRef.current?.focus(); nameRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); }
    };

    /** Creates the list named in the form. It has to reach the store before the task that refers to it. */
    const createList = async (id: string): Promise<string> => {
        const { color, textColor } = accentListColor(getAppSettings().accent);
        const created = await store.addList({ name: form.newLists.find(item => item.id === id)!.name, color, textColor } as Parameters<typeof store.addList>[0]);
        if (!created) throw new Error('the list could not be created');
        // From now on a second try uses the list instead of making another one.
        setForm(current => ({ ...current, listId: created.id, newLists: current.newLists.filter(item => item.id !== id) }));
        for (let i = 0; i < 5 && !latestStore.current.lists.some(item => item.id === created.id); i++) await new Promise(resolve => setTimeout(resolve, 100));
        return created.id;
    };
    const save = async () => {
        if (!hasTitle || !listId) { pointAtMissing(); return; }
        setProgress('saving');
        setError('');
        try {
            const finalListId = form.newLists.some(item => item.id === listId) ? await createList(listId) : listId;
            const data = taskOfForm({ ...form, subtasks: withNewSubtask(form.subtasks) }, finalListId, initial, task);
            if (returning) await latestStore.current.updateTask({ ...broughtBack(returning, data.dueDate), ...data });
            else if (isNew) await latestStore.current.addTask(data);
            else await latestStore.current.updateTask(withSubtasksOfForm(task as Task, withMovesOfForm(task as Task, { ...task, ...data } as Task)));
            setProgress('saved');
            await savedPause();
            close.leave();
        } catch (reason) {
            logger.error('Failed to save task', reason, 'AddTaskScreen');
            setProgress(null);
            setError(taskError(reason));
        }
    };
    const remove = async () => {
        try {
            await store.deleteTask(task!.id!);
            close.leave();
        } catch (reason) {
            logger.error('Failed to delete task', reason, 'AddTaskScreen');
            setError('the task was not deleted. try again.');
        }
    };

    /** The preview adds a history entry. It has to go too, or "back" after saving would stop at this form.
     * The function stays the same: the preview listens for that step, and a new one would make it subscribe again in the middle of it. */
    const closePreview = useCallback(() => { if (window.history.state?.imagePreviewOpen) window.history.back(); else setPreview(null); }, []);

    const isBlocked = isViewOnly(listId);
    const state: SaveState = progress ?? (isBlocked || isUploading ? 'blocked' : !hasTitle || !listId ? 'missing' : !isNew && !isDirty ? 'unchanged' : 'ready');
    const label = isBlocked ? 'view only' : isUploading ? 'uploading photos' : !hasTitle ? 'name the task first' : !listId ? 'choose a list first' : state === 'unchanged' ? 'no changes yet' : returning ? 'bring back' : 'save task';
    const closeLayer = () => {
        if (preview !== null) closePreview();
        else if (newListName !== null) setNewListName(null);
        else if (open) setOpen(null);
        else return false;
        return true;
    };

    const main = <>
        <div className={`ed-card ${isMissing ? 'is-missing' : ''}`}>
            <NameFields inputRef={nameRef} placeholder="what needs to be done?" title={form.title} details={form.details} hasFocus={isNew && !form.title} onChange={set} />
            {returning ? <div className="th-back"><RotateCcw size={18} aria-hidden="true" /><span>the finished one comes back</span><button type="button" onClick={startNew}>make a new one</button></div>
                : isNew && <TitleHints hints={taskHints(form.title, store.tasks, listId)} onPick={bringBack} />}
            <button type="button" className="ed-pick" aria-label={`list: ${listName ?? 'not chosen'}`} aria-expanded={open === 'list'} onClick={() => toggle('list')}>
                <span className={list && feedTone(list.color)} aria-hidden="true"><span className="fd-shape shape-cookie is-dot" /></span><span className="user-text">{listName ?? 'choose a list'}</span><Chevron open={open === 'list'} size={20} />
            </button>
            <Fold open={open === 'list'}><div className="ed-chips">
                {lists.map(item => <Chip key={item.id} isOn={item.id === listId} disabled={isViewOnly(item.id)} onClick={() => pickList(item.id)}>
                    <span className={feedTone(item.color)} aria-hidden="true"><span className="fd-shape shape-cookie" /></span><span className="user-text">{item.name}</span>
                    {isViewOnly(item.id) ? <small>view only</small> : item.isShared && <small>shared</small>}
                </Chip>)}
                {form.newLists.map(item => <Chip key={item.id} isOn={item.id === listId} onClick={() => pickList(item.id)}><span className="user-text">{item.name}</span><small>new</small></Chip>)}
                {newListName === null ? <Chip onClick={() => setNewListName('')}><Plus size={18} aria-hidden="true" />new list</Chip>
                    : <div className="ed-new-list">
                        <input className="user-text" aria-label="list name" placeholder="list name" autoFocus value={newListName} onChange={event => setNewListName(event.target.value)}
                            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addNewList(); } }} />
                        <Chip isOn onClick={addNewList}>add</Chip>
                    </div>}
            </div></Fold>
        </div>
        <Group title="subtasks">
            {[...form.subtasks].sort((a, b) => a.position - b.position).map(item => {
                const date = tickDay(item);
                const isDone = item.completedOn.includes(date);
                return <div key={item.id} className="ed-row ed-subtask">
                    <button type="button" className={`fd-subcheck ${isDone ? 'is-on' : ''}`} aria-label={`done: ${item.title}`} aria-pressed={isDone}
                        onClick={() => setSubtask(item.id, { completedOn: isDone ? item.completedOn.filter(day => day !== date) : [...item.completedOn, date] })}><span><Check size={14} strokeWidth={3.5} aria-hidden="true" /></span></button>
                    <input className={`user-text ${isDone ? 'is-done' : ''}`} aria-label="subtask" value={item.title} onChange={event => setSubtask(item.id, { title: event.target.value })}
                        onBlur={() => { if (!item.title.trim()) removeSubtask(item.id); }}
                        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                    <button type="button" className="fd-icon" aria-label={`remove ${item.title}`} onClick={() => removeSubtask(item.id)}><X size={20} aria-hidden="true" /></button>
                </div>;
            })}
            {/* Text left here is saved too. Adding it on blur would move the rows under the finger. */}
            <div className="ed-row ed-subtask">
                <span className="is-plus" aria-hidden="true"><Plus size={22} /></span>
                <input className="user-text" aria-label="add a subtask" placeholder="add a subtask" enterKeyHint="next" value={newSubtask} onChange={event => setNewSubtask(event.target.value)}
                    onKeyDown={event => {
                        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                        event.preventDefault();
                        addSubtask();
                    }} />
            </div>
            <div className="fd-row-hints"><TitleHints hints={subtaskHints(newSubtask, form.subtasks, form.dueDate)} onPick={id => { setSubtask(id, { completedOn: form.subtasks.find(item => item.id === id)!.completedOn.filter(day => day < form.dueDate) }); setNewSubtask(''); }} /></div>
        </Group>
    </>;
    const more = <>
        {list?.isShared && <Group title="who has to do it"><div className="ed-row is-padded">
            <Segments label="who has to do it" value={form.completionMode} onChange={completionMode => set({ completionMode })}
                options={[{ value: 'any', label: 'any one person' }, { value: 'all', label: 'everyone' }]} />
        </div></Group>}
        <Group title="when">
            <div className="ed-row is-padded"><DateField label="date" value={form.dueDate} min={form.repeat ? undefined : getToday()} onChange={dueDate => set({ dueDate })} /></div>
            <Row icon={Clock} name="time" value={form.time ?? 'any time'}
                extra={form.time && <>{form.remindBefore === null ? <BellOff size={14} aria-hidden="true" /> : <Bell size={14} aria-hidden="true" />}{REMIND_OPTIONS.find(item => item.value === String(form.remindBefore ?? 'never'))!.label}</>} extraText={remindText(form.remindBefore)} isSet={!!form.time} isOpen={open === 'time'} onToggle={() => toggle('time')}>
                <Chips label="time" value={form.time ?? 'any time'} onChange={time => setTime(time === 'any time' ? null : time)} options={['any time', ...TIMES].map(value => ({ value, label: value }))} />
                <TimeInputs value={form.time ?? ':'} onChange={setTime} />
                {form.time && <><h3>remind me</h3>
                    <Chips label="remind me" value={form.remindBefore === null ? 'never' : String(form.remindBefore)} options={REMIND_OPTIONS}
                        onChange={before => { if (before !== 'never') void requestAccess(); set({ remindBefore: before === 'never' ? null : Number(before) }); }} /></>}
            </Row>
            {form.time && form.remindBefore !== null && <ReminderNote access={access} requestAccess={requestAccess} />}
            <Row icon={Flag} name="deadline" note={form.repeat ? 'not for tasks that repeat' : undefined} value={form.repeat ? '' : form.deadline ? deadlineText(form.deadline) : 'none'} isSet={!!form.deadline} isDisabled={!!form.repeat}
                isOpen={open === 'deadline' && !form.repeat} onToggle={() => toggle('deadline')}>
                <Chips label="deadline" value={form.deadline ?? 'none'} onChange={date => set({ deadline: date === 'none' ? null : date })} options={[{ value: 'none', label: 'none' }, ...deadlinePresets(form.dueDate)]} />
                <MonthGrid key={form.deadline} value={form.deadline ?? ''} min={getToday()} onChange={deadline => set({ deadline })} />
            </Row>
            {!form.repeat && form.deadline && form.dueDate > form.deadline && <div className="ed-row is-padded ed-reminder-note" role="status">
                <p className="ed-hint">the task is planned for {dateText(form.dueDate)}, after its deadline.</p>
                {form.deadline >= getToday() && <Chip isOn onClick={() => set({ dueDate: form.deadline! })}>plan it for {dateText(form.deadline)}</Chip>}
            </div>}
            <Row icon={Repeat} name="repeat" value={repeatText(form.repeat)} isSet={!!form.repeat} isOpen={open === 'repeat'} onToggle={() => toggle('repeat')}>
                <RepeatField isOptional value={form.repeat} date={form.dueDate} onChange={repeat => set({ repeat })} />
            </Row>
            <SwitchRow icon={ArrowRightToLine} name="move to the next day" note={isDaily ? 'not needed, the task repeats every day' : 'stays on your list until it is done'}
                isOn={form.carryOver && !isDaily} isDisabled={isDaily} onChange={carryOver => set({ carryOver })} />
        </Group>
        <Group title="priority"><div className="ed-row is-padded">
            <Segments className="is-tight" label="priority" value={form.urgency ?? 'none'} options={PRIORITIES} onChange={value => set({ urgency: value === 'none' ? null : value as Urgency })} />
        </div></Group>
        <Group title="photos">
            <PhotoField images={form.images} onUpload={uploadTaskImages} onUploading={setIsUploading} onOpen={setPreview}
                onChange={update => setForm(current => ({ ...current, images: update(current.images) }))} />
        </Group>
    </>;
    return <>
        <EditorFrame kind="task" isNew={isNew} windowed={windowed} isStill={!!draft} name={task?.title ?? ''} close={close} closeLayer={closeLayer}
            onSwitchKind={onSwitchKind && !isUploading ? () => onSwitchKind({ ...form, subtasks: withNewSubtask(form.subtasks) }) : undefined}
            onDelete={canDelete ? remove : undefined} save={{ state, label, onClick: () => void save() }}
            notice={error || (isBlocked ? 'you can only view this list, so its tasks cannot be changed.' : '')} main={main} more={more} />
        {preview !== null && <ImagePreview images={form.images} isOpen initialIndex={preview} onClose={closePreview} />}
    </>;
};

/** After a reload the task comes as a bare id first. */
const isStub = (task: Partial<Task> | null | undefined) => !!task?.id && task.title === undefined;

/** The form is built once, from the first full task: later steps through history do not reset it. */
const AddTaskScreen: React.FC<AddTaskScreenProps> = props => {
    const [task, setTask] = useState(props.taskToEdit);
    if (isStub(task) && !isStub(props.taskToEdit)) setTask(props.taskToEdit);
    return <TaskEditor key={isStub(task) ? 'stub' : 'task'} {...props} taskToEdit={task} />;
};

export default AddTaskScreen;
