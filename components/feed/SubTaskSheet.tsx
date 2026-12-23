import React from 'react';
import { CalendarDays, Repeat } from 'lucide-react';
import type { SubTask } from '../../types';
import EditDelete from './EditDelete';
import Sheet from './Sheet';
import { TaskCheck } from './ui';

/** Everything about one subtask: opened by a tap on its row, like TaskSheet. Absent handlers hide their buttons. */
export default function SubTaskSheet({ subtask, taskTitle, tone, checked, onClose, onToggle, onMoveDate, onEdit, onDelete }: {
    subtask: SubTask; taskTitle: string; tone: string; checked: boolean; onClose: () => void;
    onToggle?: () => void; onMoveDate?: () => void; onEdit?: () => void; onDelete?: () => void;
}) {
    return <Sheet label={subtask.title} className={tone} onClose={onClose}
        footer={(onEdit || onDelete) && (close => <EditDelete close={close} onEdit={onEdit} onDelete={onDelete} />)}>{close => <>
        <div className="flex items-start gap-1 -ml-2">
            <TaskCheck checked={checked} onToggle={onToggle}
                label={checked ? `mark subtask as incomplete: ${subtask.title}` : `mark subtask as complete: ${subtask.title}`} />
            <div className="min-w-0 flex-1 pt-2">
                <h2 className="user-text">{subtask.title}</h2>
                <div className="fd-meta mt-1">
                    <span className="user-text">{taskTitle}</span>
                    {subtask.repeat && <span><Repeat size={14} aria-hidden="true" />repeats</span>}
                </div>
            </div>
        </div>
        {subtask.details && <p className="user-text whitespace-pre-line break-words">{subtask.details}</p>}
        {onMoveDate && <div className="fd-group is-actions" role="group" aria-label="actions">
            <button type="button" onClick={() => close(onMoveDate)}><CalendarDays size={22} aria-hidden="true" />move</button>
        </div>}
    </>}</Sheet>;
}
