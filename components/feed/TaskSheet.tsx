import React from 'react';
import { ArrowRight, CalendarDays, Clock, CornerDownRight, Image as ImageIcon, Repeat, SkipForward } from 'lucide-react';
import type { List, Task, Urgency } from '../../types';
import { useStore } from '../../context/AppContext';
import { feedTone } from '../../utils/listColors';
import { getNextDay, getTomorrow, movedTo } from '../../utils/dateUtils';
import { remindText, taskTime } from '../../utils/taskTime';
import { logger } from '../../utils/logger';
import EditDelete from './EditDelete';
import Sheet from './Sheet';
import { showSnack } from './snackbar';
import { DeadlineMark, People, TaskCheck, URGENCY_SHAPE, type Person } from './ui';

const URGENCIES: Urgency[] = [null, 'low', 'medium', 'urgent'];

/** Everything about one task: opened by a tap on its row. Absent handlers hide their buttons. */
export default function TaskSheet({ task, list, checked, people, currentDate, onClose, onToggle, onUpdate, onMoveDate, onSkip, onAddSubtask, onEdit, onDelete, onOpenImages }: {
    task: Task; list?: List | null; checked: boolean; people: Person[]; currentDate?: string; onClose: () => void;
    onToggle?: () => void; onUpdate?: (task: Task) => Promise<void>; onMoveDate?: () => void; onSkip?: () => void;
    onAddSubtask?: () => void; onEdit?: () => void; onDelete?: () => void; onOpenImages?: () => void;
}) {
    const { lists } = useStore();
    const update = (changes: Partial<Task>, then?: () => void) => {
        onUpdate?.({ ...task, ...changes }).then(then, error => {
            logger.error('Failed to update task', error, 'TaskSheet');
            showSnack('could not save the task');
        });
    };
    /** Puts the changed fields back without touching what changed meanwhile. */
    const undo = (changes: Partial<Task>) => (store: ReturnType<typeof useStore>) => {
        const latest = store.tasks.find(item => item.id === task.id);
        return latest && store.updateTask({ ...latest, ...changes });
    };
    const time = taskTime(task);
    const deadline = task.repeat ? null : task.deadline;
    const tomorrow = getTomorrow();
    const nextDay = currentDate && currentDate >= tomorrow ? getNextDay(currentDate) : tomorrow;
    const listName = (list ?? lists.find(item => item.id === task.listId))?.name;

    return <Sheet label={task.title} className={feedTone(list?.color ?? '')} onClose={onClose}
        footer={(onEdit || onDelete) && (close => <EditDelete close={close} onEdit={onEdit} onDelete={onDelete} />)}>{close => <>
        <div className="flex items-start gap-1 -ml-2">
            <TaskCheck checked={checked} urgency={task.urgency} onToggle={onToggle}
                label={checked ? `mark task as incomplete: ${task.title}` : `mark task as complete: ${task.title}`} />
            <div className="min-w-0 flex-1 pt-2">
                <h2 className="user-text">{task.title}</h2>
                <div className="fd-meta mt-1">
                    {listName && <span className="user-text">{listName}</span>}
                    {time && <span><Clock size={14} aria-hidden="true" />{time.time}, {remindText(time.before)}</span>}
                    {task.repeat && <span><Repeat size={14} aria-hidden="true" />repeats</span>}
                    {deadline && <DeadlineMark deadline={deadline} day={currentDate} isDone={checked} />}
                    <People people={people} title="completed by" />
                </div>
            </div>
        </div>
        {task.details && <p className="user-text whitespace-pre-line break-words">{task.details}</p>}
        {onOpenImages && !!task.images?.length && <div><button type="button" className="fd-pill" onClick={() => close(onOpenImages)}>
            <ImageIcon size={18} aria-hidden="true" />{task.images.length} {task.images.length === 1 ? 'attachment' : 'attachments'}
        </button></div>}
        {onUpdate && <>
            <h3>priority</h3>
            <div className="fd-group" role="group" aria-label="priority">
                {URGENCIES.map(urgency => <button key={urgency ?? 'none'} type="button" aria-pressed={(task.urgency ?? null) === urgency} onClick={() => update({ urgency })}>
                    <span className={`fd-glyph ${URGENCY_SHAPE[urgency ?? 'none']}`} aria-hidden="true" />{urgency ?? 'none'}
                </button>)}
            </div>
        </>}
        {(onUpdate || onMoveDate || onSkip || onAddSubtask) && <div className="fd-group is-actions" role="group" aria-label="actions">
            {onUpdate && currentDate && !task.repeat && <button type="button" onClick={() => close(() => update(movedTo(task, nextDay),
                () => showSnack((nextDay === tomorrow ? 'moved to tomorrow' : 'moved to the next day') + (deadline && nextDay > deadline ? ', after the deadline' : ''), undo({ dueDate: task.dueDate }))))}>
                <ArrowRight size={22} aria-hidden="true" />{nextDay === tomorrow ? 'tomorrow' : 'next day'}
            </button>}
            {onMoveDate && <button type="button" onClick={() => close(onMoveDate)}><CalendarDays size={22} aria-hidden="true" />move</button>}
            {onSkip && <button type="button" onClick={() => close(() => { onSkip(); showSnack('skipped for this day', undo({ skippedOn: task.skippedOn ?? [] })); })}>
                <SkipForward size={22} aria-hidden="true" />skip
            </button>}
            {/* Right away, within the tap: a phone opens the keyboard only then. */}
            {onAddSubtask && <button type="button" onClick={() => { onAddSubtask(); close(); }}><CornerDownRight size={22} aria-hidden="true" />subtask</button>}
        </div>}
    </>}</Sheet>;
}
