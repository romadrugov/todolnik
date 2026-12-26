import React, { useRef, useState } from 'react';
import { ArrowRightToLine, CornerDownRight, Repeat } from 'lucide-react';
import { isEqual } from 'lodash-es';
import type { SubTask } from '../types';
import EditorFrame, { useEditorClose, useEditorSave, type SaveState } from '../components/editor/EditorFrame';
import { DateField, Group, NameFields, RepeatField, Row, Segments, SwitchRow } from '../components/editor/fields';
import { dateText, isEveryDay, repeatText } from '../components/editor/format';
import { useStore } from '../context/AppContext';
import { getToday } from '../utils/dateUtils';
import TitleHints from '../components/TitleHints';
import { subtaskHints } from '../utils/titleHints';

interface EditSubtaskScreenProps {
    onDone: () => void;
    /** Without an id it is a new one. */
    subtask: SubTask;
    taskId: string;
    /** Desktop: shown as a window over the current screen. */
    windowed?: boolean;
}

const EditSubtaskScreen: React.FC<EditSubtaskScreenProps> = ({ onDone, subtask, taskId, windowed = false }) => {
    const { tasks, addSubtask, updateSubtask, deleteSubtask } = useStore();
    const isNew = !subtask.id;
    const task = tasks.find(item => item.id === taskId);
    const taskDate = task?.dueDate || getToday();
    const [initial] = useState(() => ({
        title: isNew ? '' : subtask.title,
        details: subtask.details || '',
        /** Null follows the date of the task. */
        dueDate: subtask.dueDate || null,
        repeat: subtask.repeat || null,
        carryOver: subtask.carryOver ?? true,
    }));
    // The text typed in the quick field is already a change of a new subtask.
    const [form, setForm] = useState(() => ({ ...initial, title: subtask.title }));
    const set = (change: Partial<typeof form>) => setForm(current => ({ ...current, ...change }));
    const [isRepeatOpen, setIsRepeatOpen] = useState(false);
    const [isMissing, setIsMissing] = useState(false);
    const nameRef = useRef<HTMLTextAreaElement>(null);

    /** The same day as the task's is no date of its own. */
    const ownDate = (date: string | null) => date === taskDate ? null : date;
    const isDirty = !isEqual({ ...form, dueDate: ownDate(form.dueDate) }, { ...initial, dueDate: ownDate(initial.dueDate) });
    const close = useEditorClose(isDirty, onDone);
    const { progress, error, save, remove } = useEditorSave('subtask', close.leave);
    const title = form.title.trim();
    const isDaily = isEveryDay(form.repeat);

    const submit = () => {
        if (!title) {
            // The class has to go away first for the card to shake again.
            setIsMissing(false);
            requestAnimationFrame(() => setIsMissing(true));
            nameRef.current?.focus();
            return;
        }
        const data = {
            title,
            details: form.details || undefined,
            dueDate: ownDate(form.dueDate) ?? undefined,
            repeat: form.repeat,
            // A subtask that comes every day has nothing to move.
            carryOver: form.carryOver && !isDaily,
        };
        // It could have been completed or moved since the form was opened.
        const current = task?.subtasks?.find(item => item.id === subtask.id) ?? subtask;
        void save(() => isNew ? addSubtask(taskId, data) : updateSubtask(taskId, { ...current, ...data }));
    };
    const state: SaveState = progress ?? (!title ? 'missing' : !isNew && !isDirty ? 'unchanged' : 'ready');
    const label = !title ? 'name the subtask first' : state === 'unchanged' ? 'no changes yet' : 'save subtask';
    const today = getToday();

    return <EditorFrame kind="subtask" isNew={isNew} windowed={windowed} name={subtask.title} close={close}
        closeLayer={() => { setIsRepeatOpen(false); return isRepeatOpen; }}
        onDelete={isNew ? undefined : () => remove(() => deleteSubtask(taskId, subtask.id))}
        save={{ state, label, onClick: submit }} notice={error} main={<>
            <div className={`ed-card ${isMissing ? 'is-missing' : ''}`}>
                <NameFields inputRef={nameRef} placeholder="what is the step?" title={form.title} details={form.details} hasFocus={isNew} onChange={set} />
                {isNew && <TitleHints hints={subtaskHints(form.title, task?.subtasks ?? [], today)} onPick={id => {
                    const old = task!.subtasks!.find(item => item.id === id)!;
                    void save(() => updateSubtask(taskId, { ...old, details: form.details || old.details, completedOn: old.completedOn.filter(day => day < today) }));
                }} />}
                {task && <p className="ed-summary is-parent"><CornerDownRight size={18} aria-hidden="true" /><span className="user-text">{task.title}</span></p>}
            </div>
            <Group title="when">
                <div className="ed-row is-padded">
                    <Segments label="date" value={form.dueDate ? 'own' : 'task'} options={[{ value: 'task', label: 'with the task' }, { value: 'own', label: 'on its own day' }]}
                        onChange={value => set({ dueDate: value === 'task' ? null : form.dueDate ?? (task?.repeat || taskDate < today ? today : taskDate) })} />
                    {form.dueDate ? <DateField label="own day" value={form.dueDate} min={form.repeat ? undefined : today} onChange={dueDate => set({ dueDate })} />
                        : <p className="ed-hint">{task?.repeat ? `the task repeats: ${repeatText(task.repeat)}` : `the task is set for ${dateText(taskDate)}`}</p>}
                </div>
                <Row icon={Repeat} name="repeat" value={repeatText(form.repeat)} isSet={!!form.repeat} isOpen={isRepeatOpen} onToggle={() => setIsRepeatOpen(!isRepeatOpen)}>
                    <RepeatField isOptional value={form.repeat} date={form.dueDate ?? taskDate} onChange={repeat => set({ repeat })} />
                </Row>
                <SwitchRow icon={ArrowRightToLine} name="move to the next day" note={isDaily ? 'not needed, the subtask repeats every day' : 'stays on your list until it is done'}
                    isOn={form.carryOver && !isDaily} isDisabled={isDaily} onChange={carryOver => set({ carryOver })} />
            </Group>
        </>} />;
};

export default EditSubtaskScreen;
