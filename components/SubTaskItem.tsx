import React from 'react';
import { Check } from 'lucide-react';
import type { SubTask } from '../types';

interface SubTaskItemProps {
  subtask: SubTask;
  onToggle: (subtaskId: string) => void;
  /** Opens the sheet with everything about the subtask. */
  onOpen: () => void;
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
  onOpen,
  isCompleted = false,
  draggable = false,
  onDragStart,
  onDragEnter,
  onDragEnd,
  onDrop,
  isBeingDragged = false,
}) => {
  // Text must not be selected instead of being dragged on iOS Safari
  const noSelection = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    e.currentTarget.style.userSelect = 'none';
    e.currentTarget.style.webkitUserSelect = 'none';
  };

  return (
    <div
      className={`fd-subtask ${isBeingDragged ? 'is-dragged' : ''}`}
      style={draggable ? {
        userSelect: 'none',
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        touchAction: 'pan-y', // Allow vertical scrolling while enabling drag
      } : undefined}
      onClick={onOpen}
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
      <div className="fd-text">
        <div
          role="button"
          tabIndex={0}
          aria-haspopup="dialog"
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            onOpen();
          }}
        >
          <span className={`fd-strike user-text ${isCompleted ? 'is-on' : ''}`}>{subtask.title}</span>
        </div>
        {subtask.details && <span className="fd-detail user-text">{subtask.details}</span>}
      </div>
    </div>
  );
};

export default SubTaskItem;
