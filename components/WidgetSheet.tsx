import React, { useEffect, useState } from 'react';
import { useStore } from '../context/AppContext';
import type { Habit, Task } from '../types';
import { getToday } from '../utils/dateUtils';
import { logger } from '../utils/logger';
import { DEFAULT_HABIT_DISPLAY } from '../utils/unifiedHome';
import HabitCard from './feed/HabitCard';
import { showSnack } from './feed/snackbar';
import StatsSheet from './feed/StatsSheet';
import TaskItem from './TaskItem';

/** The sheet that a tap on a widget of the Android app opens. The card or row it belongs to may be folded away in the feed,
 * so one of its own stands here, hidden. */
export default function WidgetSheet({ target, onClose, onDay, onEditTask, onEditHabit }: {
    target: string; onClose: () => void; onDay: (date: string) => void; onEditTask: (task: Task) => void; onEditHabit: (habit: Habit) => void;
}) {
    const { user, tasks, lists, habits, getListRole, toggleTaskCompletion, updateTask, deleteTask, skipTask,
        toggleHabitCompletion, updateGoalProgress, updateHabit, deleteHabit } = useStore();
    const [kind, id] = target.split(':');
    const task = kind === 'task' && tasks.find(item => item.id === id);
    const habit = kind === 'habit' && habits.find(item => item.id === id);
    const listId = task ? task.listId : '';
    const [canManage, setCanManage] = useState<boolean | null>(null);
    useEffect(() => {
        if (!listId || !user?.id) return;
        let isGone = false;
        getListRole(listId, user.id).catch(() => null).then(role => { if (!isGone) setCanManage(role !== 'view'); });
        return () => { isGone = true; };
    }, [listId, user?.id, getListRole]);

    const attempt = (change: Promise<void>) => { change.catch(error => {
        logger.error('Failed to save a change', error, 'WidgetSheet');
        showSnack('could not save the change');
    }); };
    if (kind === 'stats') return <StatsSheet onDay={onDay} onClose={onClose} />;
    if (task && canManage !== null) return <div hidden>
        <TaskItem startsOpen task={task} list={lists.find(list => list.id === task.listId)} currentDate={getToday()} onEdit={onEditTask}
            {...(canManage && {
                onToggle: () => attempt(toggleTaskCompletion(task.id, getToday())), onUpdate: updateTask,
                onDelete: () => attempt(deleteTask(task.id)), onSkip: (taskId: string, date: string) => attempt(skipTask(taskId, date)),
            })} />
    </div>;
    if (habit) return <div hidden>
        <HabitCard startsOpen habit={habit} display={DEFAULT_HABIT_DISPLAY} date={getToday()} onEdit={onEditHabit}
            onToggle={(habitId, date, action) => attempt(toggleHabitCompletion(habitId, date, action))}
            onProgress={(habitId, date, progress) => attempt(updateGoalProgress(habitId, date, progress))}
            onUpdate={updateHabit} onDelete={habitId => attempt(deleteHabit(habitId))} />
    </div>;
    return null;
}
