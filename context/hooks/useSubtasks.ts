/**
 * Hook for managing subtask CRUD operations
 * Handles creating, updating, deleting subtasks, updating subtask order, and toggling subtask completion
 */

import { useCallback, type Dispatch, type SetStateAction } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { toLocalISOString } from '../../utils/dateUtils';
import { dueOfTicked, isSubtaskForDate } from '../../utils/dateUtils';
import type { Task, SubTask } from '../../types';
import { logger } from '../../utils/logger';

/**
 * Hook parameters
 */
interface UseSubtasksParams {
  /** Current tasks array */
  tasks: Task[];
  /** Setter for tasks state */
  setTasks: Dispatch<SetStateAction<Task[]>>;
  /** Function to update a task (used to persist subtask changes) */
  updateTask: (task: Task) => Promise<void>;
  /** Function to get current user ID */
  getCurrentUserId: () => string | null;
}

/**
 * Return type for useSubtasks hook
 */
interface UseSubtasksReturn {
  /** Add a new subtask to a task */
  addSubtask: (taskId: string, subtaskData: Omit<SubTask, 'id' | 'completedOn' | 'position'>) => Promise<void>;
  /** Update an existing subtask */
  updateSubtask: (taskId: string, subtask: SubTask) => Promise<void>;
  /** Delete a subtask from a task */
  deleteSubtask: (taskId: string, subtaskId: string) => Promise<void>;
  /** Update the order of subtasks in a task */
  updateSubtaskOrder: (taskId: string, reorderedSubtasks: SubTask[]) => Promise<void>;
  /** Toggle subtask completion for a specific date */
  toggleSubtaskCompletion: (taskId: string, subtaskId: string, date: string) => Promise<void>;
}

/**
 * Helper function to update task completion status based on subtasks
 * Checks all relevant dates and updates task.completedOn accordingly
 * 
 * Earlier days keep what was recorded for them: a subtask that was not there yet, or was hidden, must not undo them.
 *
 * @param task - Task with subtasks to check
 * @param changedDate - The day whose subtask was ticked, when it can be an earlier one
 * @returns Task with updated completedOn array
 */
const updateTaskCompletionFromSubtasks = (task: Task, changedDate?: string): Task => {
  // Collect all relevant dates: from task.completedOn and all subtask.completedOn
  const allDates = new Set<string>(task.completedOn || []);
  (task.subtasks || []).forEach((subtask) => {
    (subtask.completedOn || []).forEach((date) => allDates.add(date));
  });

  // Also check common dates (today, tomorrow) if not already included
  const today = toLocalISOString(new Date());
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = toLocalISOString(tomorrow);
  allDates.add(today);
  if (changedDate) allDates.add(changedDate);
  allDates.add(tomorrowStr);

  // Determine which dates should have the task marked as completed
  const newCompletedOn: string[] = [];

  for (const date of allDates) {
    const subtasksForDate = (task.subtasks || []).filter((st) => isSubtaskForDate(st, task.dueDate, date, task.repeat));

    // If there are no subtasks for this date, preserve the original task completion status
    if (subtasksForDate.length === 0 || (date < today && date !== changedDate)) {
      if (task.completedOn.includes(date)) {
        newCompletedOn.push(date);
      }
    } else {
      // If there are subtasks, task is completed if all subtasks are completed for this date
      const allSubtasksCompleted = subtasksForDate.every((st) => st.completedOn.includes(date));
      if (allSubtasksCompleted) {
        newCompletedOn.push(date);
      }
    }
  }

  return { ...task, completedOn: newCompletedOn };
};

/**
 * Hook for managing subtask CRUD operations
 * 
 * Provides functions for creating, updating, deleting subtasks, updating subtask order,
 * and toggling subtask completion. All operations automatically update the parent task
 * through the updateTask function, which handles persistence and synchronization.
 * 
 * @param params - Hook parameters
 * @returns Subtask CRUD functions
 */
export const useSubtasks = ({ tasks, setTasks, updateTask, getCurrentUserId }: UseSubtasksParams): UseSubtasksReturn => {
  /**
   * Toggle subtask completion for a specific date
   * Automatically reorders subtasks and updates parent task completion status
   */
  const toggleSubtaskCompletion = useCallback(
    async (taskId: string, subtaskId: string, date: string): Promise<void> => {
      const task = tasks.find((t) => t.id === taskId);
      if (!task || !task.subtasks) return;

      const subtask = task.subtasks.find((st) => st.id === subtaskId);
      if (!subtask) return;

      const isCompleted = subtask.completedOn.includes(date);
      const newCompletedOn = isCompleted ? subtask.completedOn.filter((d) => d !== date) : [...subtask.completedOn, date];

      const updatedSubtasks = task.subtasks.map((st) => (st.id === subtaskId ? { ...st, completedOn: newCompletedOn } : st));

      const taskWithUpdatedSubtasks = { ...task, subtasks: updatedSubtasks };
      // Update task completion status based on all subtasks for all relevant dates
      let finalTask = updateTaskCompletionFromSubtasks(taskWithUpdatedSubtasks, date);

      const isTaskTicked = !task.completedOn.includes(date) && finalTask.completedOn.includes(date);

      // CRITICAL FIX: Reorder subtasks BEFORE updating to avoid multiple updates
      const currentSubtasks = finalTask.subtasks || [];
      const visibleSubtasks = currentSubtasks.filter((st) => isSubtaskForDate(st, finalTask.dueDate, date, finalTask.repeat));

      if (visibleSubtasks.length > 0) {
        // Get the updated subtask (the one that was just toggled)
        const toggledSubtask = currentSubtasks.find((st) => st.id === subtaskId);
        if (toggledSubtask) {
          let reorderedSubtasks: SubTask[];

          if (!isCompleted) {
            // Subtask was just completed - move it to the very end of visible subtasks
            const otherVisibleSubtasks = visibleSubtasks.filter((st) => st.id !== subtaskId);
            const sortedOtherVisible = [...otherVisibleSubtasks].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
            const nonVisibleSubtasks = currentSubtasks
              .filter((st) => !isSubtaskForDate(st, finalTask.dueDate, date, finalTask.repeat))
              .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

            reorderedSubtasks = [...sortedOtherVisible, toggledSubtask, ...nonVisibleSubtasks];
          } else {
            // Subtask was uncompleted - move it to the end of uncompleted visible subtasks
            const uncompletedVisible = visibleSubtasks.filter((st) => st.id !== subtaskId && !st.completedOn.includes(date));
            const completedVisible = visibleSubtasks.filter((st) => st.id !== subtaskId && st.completedOn.includes(date));
            const nonVisibleSubtasks = currentSubtasks
              .filter((st) => !isSubtaskForDate(st, finalTask.dueDate, date, finalTask.repeat))
              .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

            const sortedUncompleted = [...uncompletedVisible].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
            const sortedCompleted = [...completedVisible].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

            reorderedSubtasks = [...sortedUncompleted, toggledSubtask, ...sortedCompleted, ...nonVisibleSubtasks];
          }

          // Update positions
          const reorderedSubtasksWithPositions = reorderedSubtasks.map((st, index) => ({
            ...st,
            position: index,
          }));

          // Update finalTask with reordered subtasks
          finalTask = { ...finalTask, subtasks: reorderedSubtasksWithPositions };
        }
      }

      // Update task with reordered subtasks in a single call
      await updateTask(isTaskTicked ? { ...finalTask, dueDate: dueOfTicked(task, date) } : finalTask);
    },
    [tasks, updateTask]
  );

  /**
   * Add a new subtask to a task
   * Automatically updates parent task completion status
   */
  const addSubtask = useCallback(
    async (taskId: string, subtaskData: Omit<SubTask, 'id' | 'completedOn' | 'position'>): Promise<void> => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('addSubtask: No authenticated user - aborting', undefined, 'useSubtasks');
        throw new Error('No authenticated user. Please sign in again.');
      }

      const task = tasks.find((t) => t.id === taskId);
      if (!task) {
        throw new Error('Task not found');
      }

      const currentSubtasks = task.subtasks || [];
      const maxPosition = currentSubtasks.length > 0 ? Math.max(...currentSubtasks.map((st) => st.position)) : -1;

      const newSubtask: SubTask = {
        id: uuidv4(),
        ...subtaskData,
        completedOn: [],
        position: maxPosition + 1,
      };

      const updatedSubtasks = [...currentSubtasks, newSubtask];
      const taskWithUpdatedSubtasks = { ...task, subtasks: updatedSubtasks };
      // Update task completion status based on all subtasks (including the new one)
      const finalTask = updateTaskCompletionFromSubtasks(taskWithUpdatedSubtasks);
      await updateTask(finalTask);
    },
    [tasks, updateTask, getCurrentUserId]
  );

  /**
   * Update an existing subtask
   * Automatically updates parent task completion status
   */
  const updateSubtask = useCallback(
    async (taskId: string, subtask: SubTask): Promise<void> => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateSubtask: No authenticated user - aborting', undefined, 'useSubtasks');
        throw new Error('No authenticated user. Please sign in again.');
      }

      const task = tasks.find((t) => t.id === taskId);
      if (!task || !task.subtasks) {
        throw new Error('Task or subtasks not found');
      }

      const updatedSubtasks = task.subtasks.map((st) => (st.id === subtask.id ? subtask : st));
      const taskWithUpdatedSubtasks = { ...task, subtasks: updatedSubtasks };
      // Update task completion status based on all subtasks (in case subtask completion changed)
      const finalTask = updateTaskCompletionFromSubtasks(taskWithUpdatedSubtasks);
      await updateTask(finalTask);
    },
    [tasks, updateTask, getCurrentUserId]
  );

  /**
   * Update the order of subtasks in a task
   */
  const updateSubtaskOrder = useCallback(
    async (taskId: string, reorderedSubtasks: SubTask[]): Promise<void> => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('updateSubtaskOrder: No authenticated user - aborting', undefined, 'useSubtasks');
        throw new Error('No authenticated user. Please sign in again.');
      }

      const task = tasks.find((t) => t.id === taskId);
      if (!task) {
        throw new Error('Task not found');
      }

      await updateTask({ ...task, subtasks: reorderedSubtasks });
    },
    [tasks, updateTask, getCurrentUserId]
  );

  /**
   * Delete a subtask from a task
   * Automatically updates parent task completion status
   */
  const deleteSubtask = useCallback(
    async (taskId: string, subtaskId: string): Promise<void> => {
      const currentUserId = getCurrentUserId();
      if (!currentUserId) {
        logger.error('deleteSubtask: No authenticated user - aborting', undefined, 'useSubtasks');
        throw new Error('No authenticated user. Please sign in again.');
      }

      const task = tasks.find((t) => t.id === taskId);
      if (!task) {
        throw new Error('Task not found');
      }

      // Handle case where task has no subtasks or subtasks array is empty
      if (!task.subtasks || task.subtasks.length === 0) {
        logger.warn('deleteSubtask: Task has no subtasks', { taskId }, 'useSubtasks');
        return;
      }

      const updatedSubtasks = task.subtasks.filter((st) => st.id !== subtaskId);
      // Ensure subtasks is always an array (even if empty)
      const taskWithUpdatedSubtasks = { ...task, subtasks: updatedSubtasks.length > 0 ? updatedSubtasks : [] };
      // Update task completion status based on remaining subtasks
      const finalTask = updateTaskCompletionFromSubtasks(taskWithUpdatedSubtasks);
      await updateTask(finalTask);
    },
    [tasks, updateTask, getCurrentUserId]
  );

  return {
    addSubtask,
    updateSubtask,
    deleteSubtask,
    updateSubtaskOrder,
    toggleSubtaskCompletion,
  };
};

