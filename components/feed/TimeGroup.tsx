import React, { useEffect, useState } from 'react';
import { CloudSun, Infinity as AnyTime, Moon, Sun, type LucideIcon } from 'lucide-react';
import type { List, ListRole, SubTask, Task } from '../../types';
import { useStore } from '../../context/AppContext';
import { taskTime } from '../../utils/taskTime';
import TaskItem from '../TaskItem';
import { DoneFooter, FeedGroup } from './ui';
import { useLingering } from './motion';

export type TaskInList = { task: Task; list: List };
const PARTS: { id: string; name: string; until: string; tone: string; icon: LucideIcon; shape: string }[] = [
    { id: 'time:morning', name: 'morning', until: '12:00', tone: 'tone-amber', icon: CloudSun, shape: 'shape-sunny' },
    { id: 'time:afternoon', name: 'afternoon', until: '18:00', tone: 'tone-orange', icon: Sun, shape: 'shape-gem' },
    { id: 'time:evening', name: 'evening', until: '24:00', tone: 'tone-indigo', icon: Moon, shape: 'shape-clover' },
    { id: 'time:any', name: 'any time', until: '', tone: 'tone-primary', icon: AnyTime, shape: 'shape-cookie' },
];
export const TIME_GROUP_IDS = PARTS.map(part => part.id);

/** Tasks of a day by the part of the day of their time. The order inside a list is kept. */
export function groupByTime(items: TaskInList[]): { id: string; items: TaskInList[] }[] {
    const partOf = ({ task }: TaskInList) => (taskTime(task) ? PARTS.find(part => part.until && taskTime(task)!.time < part.until) : undefined) ?? PARTS[PARTS.length - 1];
    return PARTS.map(part => ({
        id: part.id,
        items: items.filter(item => partOf(item) === part).sort((a, b) =>
            (taskTime(a.task)?.time ?? '').localeCompare(taskTime(b.task)?.time ?? '') || a.list.position - b.list.position || (a.task.position ?? 0) - (b.task.position ?? 0)),
    })).filter(group => group.items.length > 0);
}

/** A card with tasks of several lists. What a person may do with a task still depends on its list. */
export default function TimeGroup({ id, items, isDone, currentDate, expanded, onToggleExpanded, showCompleted, onToggleShowCompleted, onToggle, onEditTask, onEditSubtask, onDeleteTask, onSkipTask, onMoveDate, onMoveSubtaskDate }: {
    id: string; items: TaskInList[]; isDone: (item: TaskInList) => boolean; currentDate: string;
    expanded: boolean; onToggleExpanded: () => void; showCompleted: boolean; onToggleShowCompleted: () => void;
    onToggle: (taskId: string) => void; onEditTask: (task: Task) => void; onEditSubtask?: (subtask: SubTask, taskId: string) => void;
    onDeleteTask: (taskId: string) => void; onSkipTask: (taskId: string, date: string) => void;
    onMoveDate: (task: Task) => void; onMoveSubtaskDate: (subtask: SubTask, taskId: string) => void;
}) {
    const { user, getListRole, updateTask, toggleSubtaskCompletion, deleteSubtask, updateSubtaskOrder, addSubtask } = useStore();
    const [roles, setRoles] = useState<Record<string, ListRole | null>>({});
    const listIds = [...new Set(items.map(item => item.list.id))].sort().join('|');
    useEffect(() => {
        if (!user?.id) return;
        let cancelled = false;
        Promise.all(listIds.split('|').map(async listId => [listId, await getListRole(listId, user.id).catch(() => null) ?? null] as const))
            .then(entries => { if (!cancelled) setRoles(Object.fromEntries(entries)); });
        return () => { cancelled = true; };
    }, [listIds, user?.id, getListRole]);

    const byId = new Map(items.map(item => [item.task.id, item]));
    const lingering = useLingering([...byId.keys()], taskId => isDone(byId.get(taskId)!), currentDate, 750);
    const open = items.filter(item => !isDone(item) || lingering.has(item.task.id));
    const done = items.filter(item => !open.includes(item));
    const doneCount = items.filter(isDone).length;
    const part = PARTS.find(item => item.id === id)!;
    const hasFooter = open.length > 0 && done.length > 0;

    const row = ({ task, list }: TaskInList, isLast: boolean) => {
        const canManage = roles[list.id] !== 'view';
        return <div key={task.id} className="fd-slot">
            <TaskItem task={task} list={list} showListName isLast={isLast} currentDate={currentDate} showCompleted={showCompleted} showTaskMenu={canManage}
                onToggle={onToggle} onEdit={onEditTask} onSkip={onSkipTask} onMoveDate={onMoveDate}
                onToggleSubtask={(taskId, subtaskId) => toggleSubtaskCompletion(taskId, subtaskId, currentDate)}
                {...(canManage && {
                    onUpdate: updateTask, onDelete: onDeleteTask, onMoveSubtaskDate, onEditSubtask,
                    onDeleteSubtask: deleteSubtask, onUpdateSubtaskOrder: updateSubtaskOrder,
                    onAddSubtask: async (taskId: string, title: string) => { await addSubtask(taskId, { title, details: '', carryOver: true, repeat: null }); },
                })} />
        </div>;
    };
    return <FeedGroup tone={`fd-tone ${part.tone}`} name={part.name} expanded={expanded} onToggle={onToggleExpanded}
        badge={<span className={`fd-badge fd-shape ${part.shape}`} aria-hidden="true"><part.icon size={22} /></span>}
        details={doneCount === items.length ? 'all done' : `${doneCount} of ${items.length}`}>
        {open.map((item, i) => row(item, i === open.length - 1 && !hasFooter))}
        {hasFooter && <DoneFooter count={done.length} open={showCompleted} onToggle={onToggleShowCompleted} />}
        {(showCompleted || open.length === 0) && done.map((item, i) => row(item, i === done.length - 1))}
    </FeedGroup>;
}
