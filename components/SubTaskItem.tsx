import React from 'react';
import { CalendarDays, Check, Pencil, Trash2 } from 'lucide-react';
import type { SubTask } from '../types';
import { ActionsMenu, type MenuAction } from './feed/ui';

interface SubTaskItemProps {
  subtask: SubTask;
  onToggle: (subtaskId: string) => void;
  onDelete?: (subtaskId: string) => void;
  onEdit?: (subtask: SubTask) => void;
  onMoveDate?: (subtask: SubTask) => void;
  isCompleted?: boolean;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnter?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
  isBeingDragged?: boolean;
}

const SubTaskItem: React.FC<SubTaskItemProps> = ({
  subtask,
  onToggle,
  onDelete,
  onEdit,
  onMoveDate,
  isCompleted = false,
  draggable = false,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
  isBeingDragged = false,
}) => {
  const actions: MenuAction[] = [];
  if (onEdit) actions.push({ label: 'edit', icon: Pencil, onClick: () => onEdit(subtask) });
  if (onMoveDate) actions.push({ label: 'move to date', icon: CalendarDays, onClick: () => onMoveDate(subtask) });
  if (onDelete) actions.push({ label: 'delete', icon: Trash2, danger: true, onClick: () => onDelete(subtask.id) });
  // Text must not be selected instead of being dragged on iOS Safari
  const noSelection = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    e.currentTarget.style.userSelect = 'none';
    e.currentTarget.style.webkitUserSelect = 'none';
  };

  return (
    <div
      className={`fd-subtask ${isBeingDragged ? 'is-dragged' : ''} ${onEdit ? 'cursor-pointer' : ''}`}
      style={draggable ? {
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        touchAction: 'pan-y', // Allow vertical scrolling while enabling drag
      } : undefined}
      onClick={() => onEdit?.(subtask)}
      draggable={draggable}
      onDragStart={draggable ? onDragStart : undefined}
      onDragEnter={draggable ? onDragEnter : undefined}
      onDragOver={draggable ? (e) => {
        e.preventDefault();
        e.stopPropagation();
      } : undefined}
      onDragEnd={draggable ? onDragEnd : undefined}
      onDrop={draggable ? onDrop : undefined}
      onTouchStart={draggable ? noSelection : undefined}
      onTouchMove={draggable ? noSelection : undefined}
    >
      <button
        type="button"
        className={`fd-subcheck ${isCompleted ? 'is-on' : ''}`}
        onClick={(e) => { e.stopPropagation(); onToggle(subtask.id); }}
        aria-label={isCompleted ? `mark subtask as incomplete: ${subtask.title}` : `mark subtask as complete: ${subtask.title}`}
      >
        <span><Check size={14} strokeWidth={3.5} aria-hidden="true" /></span>
      </button>
      <div className="flex-1 min-w-0 py-1 break-words">
        <span className={`fd-strike user-text ${isCompleted ? 'is-on' : ''}`}>{subtask.title}</span>
        {subtask.details && <span className="fd-detail user-text">{subtask.details}</span>}
      </div>
      <ActionsMenu label="more actions" actions={actions} />
    </div>
  );
};

export default SubTaskItem;
