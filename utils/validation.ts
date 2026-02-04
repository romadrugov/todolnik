/**
 * Validation utilities for data before synchronization
 */

import type { Task, List } from '../types';

/**
 * Валидация задачи
 * @param task - данные задачи для валидации
 * @param isNewTask - если true, не требует id и position (они будут сгенерированы)
 */
export const validateTask = (task: Partial<Task>, isNewTask: boolean = false): { valid: boolean; errors: string[] } => {
  const errors: string[] = [];

  // Для новых задач id и position не требуются - они генерируются автоматически
  if (!isNewTask) {
    if (!task.id) {
      errors.push('Task ID is required');
    }

    if (task.position === undefined || task.position === null) {
      errors.push('Task position is required');
    }
  }

  if (!task.title || task.title.trim() === '') {
    errors.push('Task title is required');
  }

  if (!task.listId) {
    errors.push('Task listId is required');
  }

  if (!task.dueDate) {
    errors.push('Task dueDate is required');
  } else {
    // Проверка формата даты YYYY-MM-DD
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(task.dueDate)) {
      errors.push('Task dueDate must be in YYYY-MM-DD format');
    }
  }

  if (task.completedOn && !Array.isArray(task.completedOn)) {
    errors.push('Task completedOn must be an array');
  }

  return {
    valid: errors.length === 0,
    errors
  };
};

/**
 * Валидация списка
 * @param list - данные списка для валидации
 * @param isNewList - если true, не требует id и position (они будут сгенерированы)
 */
export const validateList = (list: Partial<List>, isNewList: boolean = false): { valid: boolean; errors: string[] } => {
  const errors: string[] = [];

  // Для новых списков id и position не требуются - они генерируются автоматически
  if (!isNewList) {
    if (!list.id) {
      errors.push('List ID is required');
    }

    if (list.position === undefined || list.position === null) {
      errors.push('List position is required');
    }
  }

  if (!list.name || list.name.trim() === '') {
    errors.push('List name is required');
  }

  return {
    valid: errors.length === 0,
    errors
  };
};

export const validateTaskListId = (listId: string, availableLists: List[]): boolean => {
  return availableLists.some(list => list.id === listId);
};
